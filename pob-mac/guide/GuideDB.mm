#import "GuideDB.h"
#import <CommonCrypto/CommonDigest.h>

static NSString *hex(const unsigned char *bytes){
    char out[65];
    for(int i=0;i<32;i++)snprintf(out+i*2,3,"%02x",bytes[i]);
    return @(out);
}
NSString *SHA256(NSData *data){
    unsigned char bytes[32];CC_SHA256(data.bytes,(CC_LONG)data.length,bytes);return hex(bytes);
}
BOOL ValidVersion(id value){
    return [value isKindOfClass:NSString.class] && [value length]<40 &&
      [value rangeOfString:@"^[0-9]+([.][0-9]+){3}$" options:NSRegularExpressionSearch].location!=NSNotFound;
}
static BOOL validDigest(id value){
    return [value isKindOfClass:NSString.class] && [value length]==64 &&
      [value rangeOfString:@"^[0-9a-f]{64}$" options:NSRegularExpressionSearch].location!=NSNotFound;
}
NSDictionary *ChooseRelease(NSDictionary *manifest,GuideDB *current){
    if(![manifest isKindOfClass:NSDictionary.class]||![manifest[@"format"] isEqual:@1])return nil;
    NSDictionary *db=manifest[@"database"];
    if(![db isKindOfClass:NSDictionary.class]||!ValidVersion(db[@"version"])||!validDigest(db[@"content"])||
       (![manifest[@"appVersion"] isKindOfClass:NSString.class] || [manifest[@"appVersion"] length]>32 ||
        [manifest[@"appVersion"] rangeOfString:@"^[0-9]+([.][0-9]+){2}$" options:NSRegularExpressionSearch].location==NSNotFound)||![manifest[@"patches"] isKindOfClass:NSArray.class])return nil;
    NSString *old=current.meta[@"version"];
    BOOL app=[manifest[@"appVersion"] compare:AppVersion options:NSNumericSearch]==NSOrderedDescending;
    if(old && [db[@"version"] compare:old options:NSNumericSearch]!=NSOrderedDescending)return @{@"app":@(app)};
    NSDictionary *file=manifest[@"full"];
    if(![file isKindOfClass:NSDictionary.class])return nil;
    for(NSDictionary *patch in manifest[@"patches"]){
        if(![patch isKindOfClass:NSDictionary.class])return nil;
        if([patch[@"from"] isEqual:old] && [patch[@"baseContent"] isEqual:current.meta[@"content"]]){
            file=patch;break;
        }
    }
    NSString *name=file[@"file"];
    if(![name isKindOfClass:NSString.class] || name.length>160 ||
       [name rangeOfString:@"^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*[.](sqlite|poe2patch)$" options:NSRegularExpressionSearch].location==NSNotFound ||
       ![file[@"size"] isKindOfClass:NSNumber.class] || [file[@"size"] longLongValue]<=0 ||
       [file[@"size"] longLongValue]>512LL*1024*1024 || !validDigest(file[@"sha256"]))return nil;
    return @{@"app":@(app),@"file":file};
}

namespace {
struct Stmt {
    sqlite3_stmt *s=nullptr;
    Stmt(sqlite3 *db,const char *sql){ if(db)sqlite3_prepare_v2(db,sql,-1,&s,nullptr); }
    ~Stmt(){sqlite3_finalize(s);}
    void bind(int i,NSString *v){sqlite3_bind_text(s,i,v.UTF8String,-1,SQLITE_TRANSIENT);}
    NSString *text(int i){const unsigned char *v=sqlite3_column_text(s,i);return v?@((const char *)v):nil;}
    int step(){return s?sqlite3_step(s):SQLITE_ERROR;}
};
bool exec(sqlite3 *db,const char *sql){return sqlite3_exec(db,sql,nullptr,nullptr,nullptr)==SQLITE_OK;}
int number(sqlite3 *db,const char *sql){Stmt q(db,sql);return q.step()==SQLITE_ROW?sqlite3_column_int(q.s,0):-1;}
bool openFile(NSURL *path,sqlite3 **db,int flags){
    if(!path.isFileURL || sqlite3_open_v2(path.fileSystemRepresentation,db,flags,nullptr)!=SQLITE_OK)return false;
    sqlite3_db_config(*db,SQLITE_DBCONFIG_DEFENSIVE,1,nullptr);
    sqlite3_limit(*db,SQLITE_LIMIT_LENGTH,8*1024*1024);
    return exec(*db,"PRAGMA trusted_schema=OFF") && number(*db,"PRAGMA user_version")==1 &&
      number(*db,"SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('metadata','files') AND sql NOT LIKE 'CREATE VIRTUAL%'")==2 &&
      number(*db,"SELECT count(*) FROM sqlite_master WHERE type IN ('view','trigger')")==0;
}
NSDictionary *metadata(sqlite3 *db){
    NSMutableDictionary *data=[NSMutableDictionary dictionary];
    Stmt q(db,"SELECT key,value FROM metadata LIMIT 32");
    while(q.step()==SQLITE_ROW){
        NSString *key=q.text(0),*v=q.text(1);
        if(!key||!v||key.length>64||v.length>256)return nil;
        data[key]=v;
    }
    return ValidVersion(data[@"version"]) && validDigest(data[@"content"])?data:nil;
}
NSString *digest(sqlite3 *db){
    CC_SHA256_CTX ctx;CC_SHA256_Init(&ctx);
    Stmt q(db,"SELECT path,part,bytes FROM files ORDER BY path,part");
    int rc;
    while((rc=q.step())==SQLITE_ROW){
        for(int i=0;i<2;i++){
            auto p=sqlite3_column_text(q.s,i);
            int n=sqlite3_column_bytes(q.s,i);
            if(!p||n>1024||strlen((const char*)p)!=n)return nil;
            CC_SHA256_Update(&ctx,p,n+1);
        }
        unsigned char one[32];CC_SHA256(sqlite3_column_blob(q.s,2),sqlite3_column_bytes(q.s,2),one);
        CC_SHA256_Update(&ctx,one,32);
    }
    if(rc!=SQLITE_DONE)return nil;
    unsigned char bytes[32];CC_SHA256_Final(bytes,&ctx);return hex(bytes);
}
bool applyRows(sqlite3 *db,sqlite3 *delta,NSDictionary *details){
    if(!exec(db,"BEGIN IMMEDIATE"))return false;
    Stmt up(db,"INSERT OR REPLACE INTO files VALUES(?,?,?)"),del(db,"DELETE FROM files WHERE path=? AND part=?"),
         meta(db,"INSERT INTO metadata VALUES(?,?)"),read(delta,"SELECT path,part,bytes FROM files");
    if(!up.s||!del.s||!meta.s)return false;
    int rc;
    while((rc=read.step())==SQLITE_ROW){
        bool remove=sqlite3_column_type(read.s,2)==SQLITE_NULL;
        auto &w=remove?del:up;
        sqlite3_reset(w.s);
        for(int i=0;i<(remove?2:3);i++) if(sqlite3_bind_value(w.s,i+1,sqlite3_column_value(read.s,i))!=SQLITE_OK)return false;
        if(w.step()!=SQLITE_DONE)return false;
    }
    if(rc!=SQLITE_DONE||!exec(db,"DELETE FROM metadata"))return false;
    for(NSString *key in details){
        if([key hasPrefix:@"base_"])continue;
        sqlite3_reset(meta.s);meta.bind(1,key);meta.bind(2,details[key]);
        if(meta.step()!=SQLITE_DONE)return false;
    }
    return exec(db,"COMMIT");
}
}
@implementation GuideDB {
    sqlite3 *_db;
}
- (void)dealloc {sqlite3_close(_db);}
+ (instancetype)open:(NSURL *)url verify:(BOOL)verify{
    GuideDB *g=[GuideDB new];
    if(!openFile(url,&g->_db,SQLITE_OPEN_READONLY)||number(g->_db,"PRAGMA application_id")!=1347372338)return nil;
    g->_url=url;
    g->_meta=metadata(g->_db);
    if(!g->_meta || (verify&&![digest(g->_db) isEqual:g->_meta[@"content"]]))return nil;
    if(number(g->_db,"SELECT count(*) FROM files WHERE path='/api/guide/campaign'")<1)return nil;
    return g;
}
- (NSData *)data:(NSString *)path{
    Stmt q(_db,"SELECT bytes FROM files WHERE path=? ORDER BY part");
    if(!q.s)return nil;
    q.bind(1,path);
    BOOL array=[path hasPrefix:@"/api/guide/"]||[path hasSuffix:@"/passives"]||[path hasSuffix:@"/skills"];
    NSMutableData *bytes=[NSMutableData data];
    int rc,n=0;
    while((rc=q.step())==SQLITE_ROW){
        if(array)[bytes appendBytes:n?",":"[" length:1];
        [bytes appendBytes:sqlite3_column_blob(q.s,0) length:sqlite3_column_bytes(q.s,0)];
        n++;
        if(bytes.length>32*1024*1024)return nil;
    }
    if(rc!=SQLITE_DONE||!n)return nil;
    if(array)[bytes appendBytes:"]" length:1];
    return bytes;
}
+ (GuideDB *)install:(NSURL *)source current:(GuideDB *)current directory:(NSURL *)root expected:(NSDictionary *)expected{
    NSFileManager *fm=NSFileManager.defaultManager;
    NSURL *temp=[root URLByAppendingPathComponent:NSUUID.UUID.UUIDString];
    NSURL *target=[root URLByAppendingPathComponent:DBName];
    if(![fm createDirectoryAtURL:root withIntermediateDirectories:YES attributes:nil error:nil])return nil;
    BOOL patch=[source.pathExtension isEqual:@"poe2patch"];
    if(patch&&!current)return nil;
    if(![fm copyItemAtURL:patch?current.url:source toURL:temp error:nil])return nil;
    BOOL ok=YES;
    if(patch){
        [fm setAttributes:@{NSFilePosixPermissions:@0600} ofItemAtPath:temp.path error:nil];
        sqlite3 *db=nullptr,*delta=nullptr;
        ok=openFile(source,&delta,SQLITE_OPEN_READONLY)&&number(delta,"PRAGMA application_id")==1347372339 &&
           openFile(temp,&db,SQLITE_OPEN_READWRITE);
        NSDictionary *m=ok?metadata(delta):nil;
        ok=ok && [m[@"base_version"] isEqual:current.meta[@"version"]] && [m[@"base_content"] isEqual:current.meta[@"content"]] &&
           [m[@"version"] compare:current.meta[@"version"] options:NSNumericSearch]==NSOrderedDescending &&
           applyRows(db,delta,m);
        sqlite3_close(db);sqlite3_close(delta);
    }
    GuideDB *test=ok?[GuideDB open:temp verify:YES]:nil;
    if(expected && (![test.meta[@"content"] isEqual:expected[@"content"]] ||
                    ![test.meta[@"version"] isEqual:expected[@"version"]]))test=nil;
    if(!test || rename(temp.fileSystemRepresentation,target.fileSystemRepresentation)!=0){
        [fm removeItemAtURL:temp error:nil];return nil;
    }
    return [GuideDB open:target verify:NO];
}
@end
