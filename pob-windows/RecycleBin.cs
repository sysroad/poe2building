using System.Runtime.InteropServices;

namespace PoE2Builds;

// Only recycle. An unavailable bin or a shell request for permanent deletion
// must fail so Library can put the files back.
public static class RecycleBin
{
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,PreserveSig=false)]
    static extern void SHCreateItemFromParsingName(string path,nint context,in Guid iid,out nint item);

    [ComImport,Guid("947AAB5F-0A5C-4C13-B4D6-4BF7836FC9F8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileOperation
    {
        void Advise(); void Unadvise();
        void SetOperationFlags(uint flags);
        void SetProgressMessage(); void SetProgressDialog(); void SetProperties(); void SetOwnerWindow();
        void ApplyPropertiesToItem(); void ApplyPropertiesToItems(); void RenameItem(); void RenameItems();
        void MoveItem(); void MoveItems(); void CopyItem(); void CopyItems();
        void DeleteItem(nint item,IFileOperationProgressSink sink);
        void DeleteItems(); void NewItem();
        void PerformOperations();
        void GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);
    }

    [ComVisible(true),Guid("04B0F1A7-9490-44BC-96E1-4296A31252E2"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IFileOperationProgressSink
    {
        void StartOperations(); void FinishOperations(int result);
        void PreRenameItem(uint flags,nint item,nint name);
        void PostRenameItem(uint flags,nint item,nint name,int result,nint dest);
        void PreMoveItem(uint flags,nint item,nint folder,nint name);
        void PostMoveItem(uint flags,nint item,nint folder,nint name,int result,nint dest);
        void PreCopyItem(uint flags,nint item,nint folder,nint name);
        void PostCopyItem(uint flags,nint item,nint folder,nint name,int result,nint dest);
        [PreserveSig] int PreDeleteItem(uint flags,nint item);
        void PostDeleteItem(uint flags,nint item,int result,nint dest);
        void PreNewItem(uint flags,nint folder,nint name);
        void PostNewItem(uint flags,nint folder,nint name,nint template,uint attrs,int result,nint dest);
        void UpdateProgress(uint total,uint done);
        void ResetTimer(); void PauseTimer(); void ResumeTimer();
    }

    [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
    public sealed class Guard : IFileOperationProgressSink
    {
        public bool Recycled {get;private set;}
        public int PreDeleteItem(uint flags,nint item)=>
            (flags&0x80)!=0 ? 0 : unchecked((int)0x80004004); // TSF_DELETE_RECYCLE_IF_POSSIBLE or E_ABORT
        public void PostDeleteItem(uint flags,nint item,int result,nint dest)=>Recycled=result>=0&&dest!=0;
        public void StartOperations(){} public void FinishOperations(int result){}
        public void PreRenameItem(uint flags,nint item,nint name){}
        public void PostRenameItem(uint flags,nint item,nint name,int result,nint dest){}
        public void PreMoveItem(uint flags,nint item,nint folder,nint name){}
        public void PostMoveItem(uint flags,nint item,nint folder,nint name,int result,nint dest){}
        public void PreCopyItem(uint flags,nint item,nint folder,nint name){}
        public void PostCopyItem(uint flags,nint item,nint folder,nint name,int result,nint dest){}
        public void PreNewItem(uint flags,nint folder,nint name){}
        public void PostNewItem(uint flags,nint folder,nint name,nint template,uint attrs,int result,nint dest){}
        public void UpdateProgress(uint total,uint done){}
        public void ResetTimer(){} public void PauseTimer(){} public void ResumeTimer(){}
    }

    public static void Move(string folder)
    {
        var clsid=new Guid("3AD05575-8857-4850-9277-11B85BDB8E09");
        var iid=new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE");
        var op=(IFileOperation)Activator.CreateInstance(Type.GetTypeFromCLSID(clsid,true)!)!;
        nint item=0;
        try{
            SHCreateItemFromParsingName(folder,0,iid,out item);
            const uint recycleOnDelete=0x80000, earlyFailure=0x100000, silent=4, noConfirmation=16, noErrorUI=1024;
            op.SetOperationFlags(recycleOnDelete|earlyFailure|silent|noConfirmation|noErrorUI);
            var guard=new Guard();
            op.DeleteItem(item,guard);
            op.PerformOperations();
            op.GetAnyOperationsAborted(out bool aborted);
            if(aborted||!guard.Recycled)throw new IOException("휴지통 이동 실패");
        }finally{
            if(item!=0)Marshal.Release(item);
            Marshal.FinalReleaseComObject(op);
        }
    }
}
