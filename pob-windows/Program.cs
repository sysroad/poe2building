using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace PoE2Builds;

internal static class Program
{
    public const string Profile="PathOfBuilding-i18n-PoE2-KR";
    public const string Version="0.0.1";

    [STAThread]
    static int Main(string[] args)
    {
        var root=Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory);
        Directory.SetCurrentDirectory(root);
        ApplicationConfiguration.Initialize();
        bool testing=args is ["--verify",_];
        try{
            if(testing){
                Verify(root,Path.GetFullPath(args[1]));
                return 0;
            }
            string home=Directory.CreateDirectory(Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),Profile)).FullName;
            Application.Run(new Shell(home,root));
            return 0;
        }catch(Exception e){
            if(testing)File.WriteAllText(Path.Combine(root,"verify-failure.txt"),e.ToString());
            else MessageBox.Show(e.Message,"PoE 2 Builds");
            return 1;
        }
    }
    static void Verify(string root,string release){
        foreach(var (file,symbol) in new[]{("SimpleGraphic","RunLuaFileAsWin"),("glfw3","glfwGetWin32Window"),
            ("lua51","luaL_newstate"),("lcurl","luaopen_lcurl")}){
            var dll=NativeLibrary.Load(Path.Combine(root,file+".dll"));
            NativeLibrary.GetExport(dll,symbol);
            NativeLibrary.Free(dll);
        }
        string tmp=Directory.CreateTempSubdirectory().FullName;
        try{
            var lib=new Library();
            lib.SetRoot(Path.Combine(tmp,"Builds"));
            if(lib.Cards().Count!=0)throw new InvalidDataException();
            var xml=File.ReadAllBytes(Path.Combine(release,"roundtrip.xml"));
            lib.Import(xml,"캐릭터");
            string id=lib.Cards().Single()["id"]!.ToString();
            lib.Edit(id,new JsonObject{["title"]="테스트",["league"]="SSF"});
            if(lib.Cards().Single()["league"]!.ToString()!="SSF"||!File.ReadAllBytes(lib.Resolve(id)).SequenceEqual(xml))throw new InvalidDataException();
            string file=lib.Resolve(id), bin=Path.Combine(tmp,"Bin");
            long modified=lib.Cards().Single()["modified"]!.GetValue<long>();
            foreach(long stamp in new[]{modified-1,modified}){
                try{
                    lib.Trash(id,stamp,_=>{
                        if(stamp!=modified)throw new InvalidOperationException("stale card");
                        throw new IOException("unavailable bin");
                    });
                    throw new InvalidOperationException("expected failure");
                }catch(IOException){}
                if(Library.DisplayTitle(file)!="테스트"||!File.ReadAllBytes(file).SequenceEqual(xml))
                    throw new InvalidDataException("rollback");
            }
            lib.Trash(id,modified,folder=>Directory.Move(folder,bin));
            string recycled=Path.Combine(bin,Path.GetFileName(file));
            if(lib.Cards().Count!=0||Library.DisplayTitle(file)!=null||Library.DisplayTitle(recycled)!="테스트"||
               !File.ReadAllBytes(recycled).SequenceEqual(xml))throw new InvalidDataException("pair");
            if(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")=="true"){
                RecycleBin.Move(bin);
                if(Directory.Exists(bin))throw new InvalidOperationException("Recycle Bin");
            }
            var data=new GuideData(tmp,root);
            if(!data.Update(release).GetAwaiter().GetResult().Changed)throw new InvalidDataException();
            data.Find();
            if(data.Read("/api/guide/campaign")==null||data.Update(release).GetAwaiter().GetResult().Changed)throw new InvalidDataException();
            var home=Directory.CreateDirectory(Path.Combine(tmp,Profile)).FullName;
            File.Copy(Path.Combine(tmp,"PoE2-Guide.sqlite"),Path.Combine(home,"PoE2-Guide.sqlite"));
            using var shell=new Shell(home,root,true);
            Application.Run(shell);
            if(!shell.Verified)throw new InvalidOperationException("Window verification did not finish.");
        }finally{try{Directory.Delete(tmp,true);}catch(IOException){}}
    }
}
