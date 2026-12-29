using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml;
using System.Xml.Linq;

namespace PoE2Builds;

// The XML and its companion metadata are the only mutable build files.
// WebView receives opaque IDs, never a filesystem path to open.
internal sealed class Library
{
    const int MaxXml = 12 << 20;
    public string Root { get; private set; } = "";
    readonly Dictionary<string,string> paths = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string,JsonObject> originals = [];
    static readonly Dictionary<string,int> limits = new(){
        ["title"]=100,["league"]=90,["skill"]=120,["creator"]=100,["editor"]=100,["source"]=2048,["note"]=5000
    };
    static string Info(string path)=>Path.Combine(Path.GetDirectoryName(path)!, "."+Path.GetFileName(path)+".pobinfo");
    static bool Link(string path)=>(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0;
    static bool Valid(string key,string value)=>limits.TryGetValue(key,out var size)&&value.Length<=size&&
        (key!="source"||value==""||(Uri.TryCreate(value,UriKind.Absolute,out var u)&&u.Scheme=="https"&&u.UserInfo==""));
    static JsonObject ReadJson(string path)
    {
        try {
            if(File.Exists(path)&&!Link(path)&&new FileInfo(path).Length<=1_000_000)
                return JsonNode.Parse(File.ReadAllBytes(path)) as JsonObject??new();
        } catch(Exception ex) when(ex is IOException or UnauthorizedAccessException or JsonException){}
        return new();
    }
    static void SaveJson(string path, JsonObject obj)
    {
        string temp=path+"."+Guid.NewGuid().ToString("N");
        try{
            File.WriteAllText(temp,obj.ToJsonString());
            File.Move(temp,path,true);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    public static byte[] Decode(string code)
    {
        if(code.Length>2_000_000)throw new InvalidDataException();
        string s=string.Concat(code.Where(c=>!char.IsWhiteSpace(c))).Replace('-','+').Replace('_','/');
        using var input=new MemoryStream(Convert.FromBase64String(s.PadRight((s.Length+3)/4*4,'=')));
        using var stream=new ZLibStream(input,CompressionMode.Decompress);
        using var output=new MemoryStream();
        var buffer=new byte[16384];
        int n;
        while((n=stream.Read(buffer))>0){
            if(output.Length+n>MaxXml)throw new InvalidDataException();
            output.Write(buffer,0,n);
        }
        return output.ToArray();
    }
    public static byte[] ReadXml(string path)
    {
        if(!File.Exists(path)||Link(path)||new FileInfo(path).Length>MaxXml)throw new InvalidDataException();
        return File.ReadAllBytes(path);
    }
    static JsonObject Inspect(byte[] bytes)
    {
        if(bytes.Length>MaxXml)throw new InvalidDataException();
        using var xml=XmlReader.Create(new MemoryStream(bytes),new XmlReaderSettings{
            DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=MaxXml});
        var doc=XDocument.Load(xml);
        var build=doc.Root?.Element("Build");
        if(doc.Root?.Name!="PathOfBuilding2"||build==null||doc.Root.Elements("Build").Skip(1).Any()||
           !int.TryParse((string?)build.Attribute("level"),out int level)||level is <1 or >100||
           (string?)build.Attribute("className") is not {Length: >0 and <=80} job)throw new InvalidDataException();
        var stats=new JsonObject();
        foreach(var stat in build.Elements("PlayerStat")){
            string? key=(string?)stat.Attribute("stat");
            if(key is "Life" or "Mana" or "EnergyShield"&&int.TryParse((string?)stat.Attribute("value"),out int value)&&value>0)
                stats[key]=value;
        }
        return new JsonObject{["base"]=job,["asc"]=(string?)build.Attribute("ascendClassName")??"",["level"]=level,
            ["league"]=(string?)doc.Root.Element("Import")?.Attribute("lastLeague")??(string?)build.Attribute("league")??"",["stats"]=stats};
    }
    static void WriteNew(string file,byte[] data)
    {
        using var dest=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None);
        dest.Write(data);
    }
    public void SetRoot(string root)
    {
        Root=Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        Directory.CreateDirectory(Root);
        paths.Clear();
        originals.Clear();
    }
    public string Import(byte[] bytes,string title)
    {
        var meta=Inspect(bytes);
        if(string.IsNullOrWhiteSpace(title))title=$"{meta["base"]} Lv.{meta["level"]}";
        foreach(var bad in Path.GetInvalidFileNameChars())title=title.Replace(bad,'-');
        title=title.Trim(' ','.');
        if(title.Length is 0 or >150||title=="~~temp~~")throw new InvalidDataException();
        for(int i=1;i<=9999;i++){
            string name=i==1?title:$"{title} ({i})";
            string file=Path.Combine(Root,name+".xml");
            if(File.Exists(file)||File.Exists(Info(file)))continue;
            WriteNew(file,bytes);
            return name;
        }
        throw new IOException();
    }
    public string Resolve(string id)
    {
        var path=paths.First(entry=>entry.Value==id).Key;
        ValidateFile(path);
        return path;
    }
    void ValidateFile(string path)
    {
        string relative=Path.GetRelativePath(Root,path);
        if(Path.IsPathRooted(relative)||relative.StartsWith("..\\",StringComparison.Ordinal)||
           !path.EndsWith(".xml",StringComparison.OrdinalIgnoreCase)||Path.GetFileName(path).StartsWith('.')||
           Path.GetFileName(path).Equals("~~temp~~.xml",StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException();
        for(var dir=Path.GetDirectoryName(path);dir!=null&&!dir.Equals(Root,StringComparison.OrdinalIgnoreCase);dir=Path.GetDirectoryName(dir))
            if(Link(dir))throw new InvalidDataException();
        Inspect(ReadXml(path));
    }
    public static string? DisplayTitle(string path)=>ReadJson(Info(path))["title"]?.ToString();
    static long Modified(string path)=>new DateTimeOffset(File.GetLastWriteTimeUtc(path)).ToUnixTimeMilliseconds();
    public string Trash(string id,long modified,Action<string> recycle)
    {
        if(originals[id]["modified"]!.GetValue<long>()!=modified)throw new IOException();
        return TrashFile(paths.First(entry=>entry.Value==id).Key,modified,recycle);
    }
    public long TrashVersion(string path)
    {
        path=Path.GetFullPath(path);
        ValidateFile(path);
        return Modified(path);
    }
    public string TrashFile(string path,long modified,Action<string> recycle)
    {
        path=Path.GetFullPath(path);
        if(TrashVersion(path)!=modified)throw new IOException();
        string info=Info(path);
        bool annotated=true;
        try{
            if((File.GetAttributes(info)&(FileAttributes.Directory|FileAttributes.ReparsePoint))!=0)
                throw new InvalidDataException();
        }catch(FileNotFoundException){annotated=false;}
        // Move both files together as a single restorable shell item.
        string name=Path.GetFileNameWithoutExtension(path);
        if(name.Length>40)name=name[..(char.IsHighSurrogate(name[39])?39:40)];
        string folder=Path.Combine(Path.GetDirectoryName(path)!,$"PoB - {name} ({Guid.NewGuid().ToString("N")[..8]})");
        string moved=Path.Combine(folder,Path.GetFileName(path));
        if(Path.Exists(folder))throw new IOException();
        Directory.CreateDirectory(folder);
        bool xmlMoved=false,infoMoved=false;
        try{
            if(Link(folder))throw new IOException();
            File.Move(path,moved);
            xmlMoved=true;
            if(annotated){
                File.Move(info,Info(moved));
                infoMoved=true;
            }
            recycle(folder);
            if(paths.Remove(path,out string? id))originals.Remove(id);
            return path;
        }catch{
            // Never replace a concurrent save, or recursively remove any files.
            try{if(infoMoved)File.Move(Info(moved),info);}
            finally{if(xmlMoved)File.Move(moved,path);}
            Directory.Delete(folder,false);
            throw;
        }
    }
    public void Edit(string id,JsonObject data)
    {
        var path=Resolve(id);
        var custom=new JsonObject();
        foreach(var pair in data){
            string text=pair.Value?.GetValue<string>().Trim()??"";
            if(!Valid(pair.Key,text))throw new InvalidDataException("입력 값 또는 출처 주소를 확인하세요.");
            if(text!=(originals[id][pair.Key]?.ToString()??"")&&(text!=""||pair.Key!="title"))custom[pair.Key]=text;
        }
        SaveJson(Info(path),custom);
    }
    public List<JsonObject> Cards()
    {
        var rows=new List<JsonObject>();
        var scan=new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=true,
            AttributesToSkip=FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint};
        originals.Clear();
        foreach(string path in Directory.EnumerateFiles(Root,"*.xml",scan)){
            string title=Path.GetFileNameWithoutExtension(path);
            if(title.StartsWith('.')||title=="~~temp~~")continue;
            try{
                var bytes=ReadXml(path);
                var row=Inspect(bytes);
                if(!paths.TryGetValue(path,out string? id))paths[path]=id=Guid.NewGuid().ToString("N");
                row["id"]=id;
                row["fileTitle"]=title;
                row["title"]=title;
                row["modified"]=Modified(path);
                string folder=Path.GetRelativePath(Root,Path.GetDirectoryName(path)!);
                row["folder"]=folder=="."?"":folder;
                originals[id]=row.DeepClone().AsObject();
                foreach(var field in ReadJson(Info(path)))
                    if(field.Value is JsonValue v&&v.TryGetValue<string>(out var text)&&Valid(field.Key,text))row[field.Key]=text;
                rows.Add(row);
            }catch(Exception ex) when(ex is XmlException or IOException or UnauthorizedAccessException or InvalidDataException){}
        }
        foreach(string key in paths.Keys.Where(p=>!originals.ContainsKey(paths[p])).ToArray())paths.Remove(key);
        return rows.OrderByDescending(row=>row["modified"]!.GetValue<long>()).ToList();
    }
}
