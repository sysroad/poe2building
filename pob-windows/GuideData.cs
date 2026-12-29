using Microsoft.Data.Sqlite;
using System.Text;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Text.Json.Nodes;

namespace PoE2Builds;

internal sealed class GuideData(string home, string install)
{
    const string FileName="PoE2-Guide.sqlite";
    public const string Latest="https://github.com/sysroad/poe2building/releases/latest";
    static readonly HttpClient transport=new(new HttpClientHandler{UseCookies=false}){Timeout=TimeSpan.FromMinutes(3)};
    string? path;
    public string? Revision {get; private set;}
    string? content;
    static SqliteCommand Query(SqliteConnection db,string sql,params object[] args){
        var q=db.CreateCommand();
        q.CommandText=sql;
        for(int i=0;i<args.Length;i++)q.Parameters.AddWithValue("$p"+i,args[i]);
        return q;
    }
    static SqliteConnection Open(string file,bool patch=false,bool writable=false){
        var db=new SqliteConnection(new SqliteConnectionStringBuilder{DataSource=file,Pooling=false,
            Mode=writable?SqliteOpenMode.ReadWrite:SqliteOpenMode.ReadOnly}.ToString());
        try{
            db.Open();
            using var schema=Query(db,"""
              PRAGMA trusted_schema=OFF;
              SELECT (SELECT application_id FROM pragma_application_id)=$p0
                  AND (SELECT user_version FROM pragma_user_version)=1
                  AND (SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('metadata','files') AND sql NOT LIKE 'CREATE VIRTUAL%')=2
                  AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type IN ('view','trigger'));
              """,patch?1347372339:1347372338);
            if(Convert.ToInt32(schema.ExecuteScalar())!=1)throw new InvalidDataException("정보 DB 형식을 확인하세요.");
            return db;
        }catch{db.Dispose();throw;}
    }
    static Dictionary<string,string> Meta(SqliteConnection db){
        using var q=Query(db,"SELECT key,value FROM metadata LIMIT 32");
        using var r=q.ExecuteReader();
        var m=new Dictionary<string,string>();
        while(r.Read())m.Add(r.GetString(0),r.GetString(1));
        if(!Regex.IsMatch(m["version"],@"^\d+(\.\d+){3}$")||!Regex.IsMatch(m["content"],"^[a-f0-9]{64}$"))throw new InvalidDataException();
        return m;
    }
    static Dictionary<string,string> Verify(string file){
        using var db=Open(file);
        var meta=Meta(db);
        using var sha=IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        using var q=Query(db,"SELECT path,part,bytes FROM files ORDER BY path,part");
        using var reader=q.ExecuteReader();
        bool campaign=false;
        while(reader.Read()){
            string key=reader.GetString(0);
            campaign|=key=="/api/guide/campaign";
            sha.AppendData(Encoding.UTF8.GetBytes(key+"\0"+reader.GetString(1)+"\0"));
            sha.AppendData(SHA256.HashData((byte[])reader[2]));
        }
        if(!campaign||Convert.ToHexStringLower(sha.GetHashAndReset())!=meta["content"])
            throw new InvalidDataException("정보 DB 검증에 실패했습니다.");
        return meta;
    }
    void Use(string file,Dictionary<string,string> meta){
        path=file;Revision=meta["version"];content=meta["content"];
    }
    public void Find(){
        foreach(string folder in new[]{home,install}){
            var file=Path.Combine(folder,FileName);
            if(!File.Exists(file))continue;
            try{Use(file,Verify(file));return;}
            catch(Exception e){System.Diagnostics.Trace.WriteLine(e.Message);}
        }
    }
    public byte[]? Read(string key){
        if(path==null)return null;
        using var db=Open(path);
        using var q=Query(db,"SELECT bytes FROM files WHERE path=$p0 ORDER BY part",key);
        using var r=q.ExecuteReader();
        bool array=key.StartsWith("/api/guide/")||key.EndsWith("/skills")||key.EndsWith("/passives");
        using var bytes=new MemoryStream();
        while(r.Read()){
            if(array)bytes.WriteByte(bytes.Length==0?(byte)'[':(byte)',');
            bytes.Write((byte[])r[0]);
            if(bytes.Length>(32<<20))throw new InvalidDataException();
        }
        if(bytes.Length==0)return null;
        if(array)bytes.WriteByte((byte)']');
        return bytes.ToArray();
    }
    void Apply(string patch,string temp){
        using var changes=Open(patch,true);
        var m=Meta(changes);
        if(path==null||Revision!=m["base_version"]||content!=m["base_content"]||Version.Parse(m["version"])<=Version.Parse(Revision))
            throw new InvalidDataException("현재 DB에 맞는 패치가 아닙니다.");
        File.Copy(path,temp);
        File.SetAttributes(temp,FileAttributes.Normal);
        using var db=Open(temp,writable:true);
        using var rows=Query(changes,"SELECT path,part,bytes FROM files");
        using var r=rows.ExecuteReader();
        using var tx=db.BeginTransaction();
        void Run(string sql,params object[] args){
            using var cmd=Query(db,sql,args);cmd.Transaction=tx;cmd.ExecuteNonQuery();
        }
        while(r.Read()){
            if(r.IsDBNull(2))Run("DELETE FROM files WHERE path=$p0 AND part=$p1",r[0],r[1]);
            else Run("INSERT OR REPLACE INTO files VALUES($p0,$p1,$p2)",r[0],r[1],r[2]);
        }
        Run("DELETE FROM metadata");
        foreach(var pair in m)if(!pair.Key.StartsWith("base_"))Run("INSERT INTO metadata VALUES($p0,$p1)",pair.Key,pair.Value);
        tx.Commit();
    }
    void Install(string file,string expected,string version){
        string temp=Path.Combine(home,Guid.NewGuid().ToString("N"));
        try{
            if(file.EndsWith(".poe2patch",StringComparison.OrdinalIgnoreCase))Apply(file,temp);
            else File.Copy(file,temp);
            var m=Verify(temp);
            if(m["content"]!=expected||m["version"]!=version)throw new InvalidDataException();
            var target=Path.Combine(home,FileName);
            File.Move(temp,target,true);
            Use(target,m);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    // The caller runs the download, verification and swap off the UI thread.
    public async Task<(bool Changed,Version App)> Update(string? localFolder=null){
        async Task<byte[]> Fetch(string file)=>localFolder==null
            ?await transport.GetByteArrayAsync(Latest+"/download/"+file)
            :await File.ReadAllBytesAsync(Path.Combine(localFolder,file));
        var bytes=await Fetch("updates.json");
        if(bytes.Length>1024*1024)throw new InvalidDataException();
        var m=JsonNode.Parse(bytes)!;
        if(m["format"]?.GetValue<int>()!=1)throw new InvalidDataException();
        var app=Version.Parse(m["appVersion"]!.ToString());
        string target=m["database"]!["version"]!.ToString();
        if(Revision!=null&&Version.Parse(target)<=Version.Parse(Revision))return (false,app);
        var record=m["patches"]!.AsArray().FirstOrDefault(p=>Revision!=null&&p!["from"]?.ToString()==Revision&&p["baseContent"]?.ToString()==content)??m["full"]!;
        var name=record["file"]!.ToString();
        long size=record["size"]!.GetValue<long>();
        if(size is <=0 or >536870912 ||name.Length>160||!Regex.IsMatch(name,@"^[A-Za-z0-9_-][A-Za-z0-9_.-]+[.](sqlite|poe2patch)$"))throw new InvalidDataException();
        var data=await Fetch(name);
        if(data.Length!=size||Convert.ToHexStringLower(SHA256.HashData(data))!=record["sha256"]!.ToString())throw new InvalidDataException();
        string tmp=Path.Combine(home,Guid.NewGuid().ToString("N")+Path.GetExtension(name));
        try{File.WriteAllBytes(tmp,data);Install(tmp,m["database"]!["content"]!.ToString(),target);}
        finally{if(File.Exists(tmp))File.Delete(tmp);}
        return (true,app);
    }
}
