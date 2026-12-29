#import <Foundation/Foundation.h>
#import <zlib.h>
#include <sys/stat.h>
#include <unistd.h>

// A build is always the editor's own XML. WebKit only gets display data and
// per-scan identifiers, never a path it can send back to the filesystem.
@interface BuildLibrary : NSObject
@property NSURL *root;
@property NSDictionary *originals, *identifiers;
- (void)migrateMetadataFrom:(NSURL *)home;
- (BOOL)edit:(NSString *)key fields:(NSDictionary *)fields;
@property NSDictionary<NSString *,NSURL *> *files;
- (NSArray *)cards;
- (NSURL *)resolve:(NSString *)key;
- (NSURL *)trash:(NSString *)key modified:(NSNumber *)modified recycle:(BOOL (^)(NSURL *))recycle;
- (NSNumber *)trashVersion:(NSURL *)file;
- (NSURL *)trashFile:(NSURL *)file modified:(NSNumber *)modified recycle:(BOOL (^)(NSURL *))recycle;
- (NSString *)importData:(NSData *)data title:(NSString *)name;
@end

static const NSUInteger maxBuildBytes=12*1024*1024;
static NSData *decodePoB(NSString *code){
    if(![code isKindOfClass:NSString.class]||!code.length||code.length>2000000)return nil;
    NSString *text=[[code stringByReplacingOccurrencesOfString:@"-" withString:@"+"]
                          stringByReplacingOccurrencesOfString:@"_" withString:@"/"];
    text=[[text componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] componentsJoinedByString:@""];
    while(text.length%4)text=[text stringByAppendingString:@"="];
    NSData *bytes=[[NSData alloc] initWithBase64EncodedString:text options:0];
    if(!bytes.length)return nil;
    uLongf length=maxBuildBytes;
    NSMutableData *result=[NSMutableData dataWithLength:length];
    if(uncompress((Bytef *)result.mutableBytes,&length,(const Bytef *)bytes.bytes,bytes.length)!=Z_OK)return nil;
    result.length=length;
    return result;
}
static NSData *readBuild(NSURL *file){
    NSNumber *size=nil,*regular=nil,*link=nil;
    if(![file getResourceValue:&regular forKey:NSURLIsRegularFileKey error:nil]||!regular.boolValue||
       ![file getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:nil]||link.boolValue||
       ![file getResourceValue:&size forKey:NSURLFileSizeKey error:nil]||size.unsignedLongLongValue>maxBuildBytes)return nil;
    return [NSData dataWithContentsOfURL:file];
}
static NSDictionary *inspectBuild(NSData *bytes){
    if(!bytes.length||bytes.length>maxBuildBytes)return nil;
    NSString *xml=[[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
    if(!xml||[xml containsString:@"<!DOCTYPE"]||[xml containsString:@"<!ENTITY"]||strlen(xml.UTF8String)!=[xml lengthOfBytesUsingEncoding:NSUTF8StringEncoding])return nil;
    NSError *err=nil;
    NSXMLDocument *doc=[[NSXMLDocument alloc] initWithXMLString:xml options:NSXMLNodeLoadExternalEntitiesNever error:&err];
    NSXMLElement *root=doc.rootElement;
    if(err||![root.name isEqual:@"PathOfBuilding2"])return nil;
    NSArray *headers=[root elementsForName:@"Build"];
    if(headers.count!=1)return nil;
    NSXMLElement *build=headers.firstObject;
    NSString *base=[build attributeForName:@"className"].stringValue;
    NSString *asc=[build attributeForName:@"ascendClassName"].stringValue;
    NSInteger level=[build attributeForName:@"level"].stringValue.integerValue;
    if(level<1||level>100||!base.length||base.length>80||asc.length>80||[base containsString:@"/"])return nil;
    NSMutableDictionary *stats=[NSMutableDictionary dictionary];
    for(NSXMLElement *node in [build elementsForName:@"PlayerStat"]){
        NSString *name=[node attributeForName:@"stat"].stringValue;
        NSInteger value=[node attributeForName:@"value"].stringValue.integerValue;
        if([@[@"Life",@"EnergyShield",@"Mana",@"CombinedDPS"] containsObject:name] && value>0)stats[name]=@(value);
    }
    NSXMLElement *origin=[root elementsForName:@"Import"].firstObject;
    NSString *league=[origin attributeForName:@"lastLeague"].stringValue ?: [build attributeForName:@"league"].stringValue;
    return @{@"league":league?:@"",@"base":base,@"asc":asc?:@"",@"level":@(level),@"stats":stats};
}
// Card annotations never replace the character file, including when the editor
// is open with unsaved changes. The adjacent hidden file stays outside the DB.
static NSURL *infoFile(NSURL *file){
    return [file.URLByDeletingLastPathComponent URLByAppendingPathComponent:
       [[@"." stringByAppendingString:file.lastPathComponent] stringByAppendingPathExtension:@"pobinfo"]];
}
static NSDictionary *validatedFields(id fields){
    if(![fields isKindOfClass:NSDictionary.class])return nil;
    NSDictionary *limits=@{@"title":@100,@"league":@90,@"skill":@120,@"creator":@100,@"editor":@100,@"source":@2048,@"note":@5000};
    NSMutableDictionary *out=[NSMutableDictionary dictionary];
    for(NSString *key in limits){
        NSString *value=fields[key];
        if(!value)continue;
        if(![value isKindOfClass:NSString.class]||value.length>[limits[key] unsignedIntegerValue])return nil;
        value=[value stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if([key isEqual:@"source"]&&value.length){
            NSURL *url=[NSURL URLWithString:value];
            if(![url.scheme.lowercaseString isEqual:@"https"]||!url.host.length||url.user||url.password)return nil;
        }
        if(value.length||![key isEqual:@"title"])out[key]=value;
    }
    return out;
}
static NSDictionary *readCard(NSURL *url){
    NSData *data=readBuild(infoFile(url));
    if(!data||data.length>100000)return nil;
    return validatedFields([NSPropertyListSerialization propertyListWithData:data options:NSPropertyListImmutable format:nil error:nil]);
}
@implementation BuildLibrary
- (void)migrateMetadataFrom:(NSURL *)home{
    NSFileManager *fm=NSFileManager.defaultManager;
    NSURL *ready=[home URLByAppendingPathComponent:@"library-ready.plist"];
    if([fm fileExistsAtPath:ready.path]||!_root)return;
    NSURL *legacy=[home URLByAppendingPathComponent:@"starter-index.plist"];
    // Only migrate metadata for existing files. Do not recreate deleted builds.
    NSDictionary *index=[NSDictionary dictionaryWithContentsOfURL:legacy];
    if(!index)return;
    for(NSDictionary *entry in index.allValues)@autoreleasepool{
        if(![entry isKindOfClass:NSDictionary.class])continue;
        NSString *path=entry[@"path"];
        if(![path isKindOfClass:NSString.class]||!path.isAbsolutePath||![path.pathExtension.lowercaseString isEqual:@"xml"])continue;
        NSURL *file=[NSURL fileURLWithPath:path];
        if(![self inside:file])continue;
        NSDictionary *meta=inspectBuild(readBuild(file));
        if(!meta)continue;
        NSMutableDictionary *info=[validatedFields(entry) mutableCopy];
        if(!info)continue;
        [info removeObjectForKey:@"title"];
        if([meta[@"league"] length])[info removeObjectForKey:@"league"];
        if([fm fileExistsAtPath:infoFile(file).path]){
            NSDictionary *existing=readCard(file);
            if(!existing)continue;
            [info addEntriesFromDictionary:existing];
        }
        if(![info writeToURL:infoFile(file) atomically:YES])return;
    }
    [@{@"initialized":@YES} writeToURL:ready atomically:YES];
}
- (BOOL)edit:(NSString *)key fields:(NSDictionary *)fields{
    NSURL *url=[self resolve:key];
    NSDictionary *info=validatedFields(fields);
    if(!url||!info)return NO;
    NSMutableDictionary *changed=[info mutableCopy];
    for(NSString *field in info){
        id initial=_originals[key][field]?:@"";
        if([info[field] isEqual:initial])[changed removeObjectForKey:field];
    }
    return [changed writeToURL:infoFile(url) atomically:YES];
}
- (BOOL)inside:(NSURL *)url{
    return url && [url.URLByResolvingSymlinksInPath.path hasPrefix:[_root.URLByResolvingSymlinksInPath.path stringByAppendingString:@"/"]];
}
- (NSArray *)cards{
    NSMutableArray *rows=[NSMutableArray array];
    NSMutableDictionary *files=[NSMutableDictionary dictionary],*identifiers=[NSMutableDictionary dictionary],*originals=[NSMutableDictionary dictionary];
    NSURL *resolvedRoot=_root.URLByResolvingSymlinksInPath;
    NSDirectoryEnumerator *iter=[NSFileManager.defaultManager enumeratorAtURL:resolvedRoot
        includingPropertiesForKeys:@[NSURLIsRegularFileKey,NSURLIsSymbolicLinkKey,NSURLFileSizeKey,NSURLContentModificationDateKey]
        options:NSDirectoryEnumerationSkipsHiddenFiles|NSDirectoryEnumerationSkipsPackageDescendants errorHandler:nil];
    for(NSURL *url in iter)@autoreleasepool{
        if(![url.pathExtension.lowercaseString isEqual:@"xml"]||[url.lastPathComponent isEqual:@"~~temp~~.xml"]||![self inside:url])continue;
        NSData *bytes=readBuild(url);
        NSMutableDictionary *info=[inspectBuild(bytes) mutableCopy];
        if(!info)continue;
        NSString *key=_identifiers[url]?:NSUUID.UUID.UUIDString;
        identifiers[url]=key;
        files[key]=url;
        NSDate *date=nil;
        [url getResourceValue:&date forKey:NSURLContentModificationDateKey error:nil];
        info[@"id"]=key;
        info[@"title"]=url.URLByDeletingPathExtension.lastPathComponent.precomposedStringWithCanonicalMapping;
        NSString *resolved=url.URLByResolvingSymlinksInPath.path;
        NSString *relative=[resolved substringFromIndex:resolvedRoot.path.length+1];
        info[@"folder"]=relative.stringByDeletingLastPathComponent.precomposedStringWithCanonicalMapping;
        info[@"modified"]=@((long long)(date.timeIntervalSince1970*1000));
        info[@"fileTitle"]=info[@"title"];
        originals[key]=[info copy];
        NSDictionary *custom=readCard(url);
        if(custom)[info addEntriesFromDictionary:custom];
        [rows addObject:info];
    }
    _files=files;_identifiers=identifiers;_originals=originals;
    return [rows sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"modified" ascending:NO],
                                               [NSSortDescriptor sortDescriptorWithKey:@"title" ascending:YES]]];
}
- (NSURL *)resolve:(NSString *)key{
    NSURL *url=_files[key];
    return [self inside:url] && inspectBuild(readBuild(url)) ? url : nil;
}
- (NSURL *)trash:(NSString *)key modified:(NSNumber *)modified recycle:(BOOL (^)(NSURL *))recycle{
    // Recheck the displayed file without reusing the directory enumerator's cached attributes.
    NSURL *original=_files[key];
    if(!original||![_originals[key][@"modified"] isEqual:modified])return nil;
    NSURL *file=[NSURL fileURLWithPath:original.path isDirectory:NO];
    NSString *folder=[_root.URLByResolvingSymlinksInPath.path stringByAppendingPathComponent:_originals[key][@"folder"]];
    if(![file.URLByResolvingSymlinksInPath.path.stringByDeletingLastPathComponent.precomposedStringWithCanonicalMapping
         isEqual:folder.precomposedStringWithCanonicalMapping])return nil;
    return [self trashFile:file modified:modified recycle:recycle];
}
- (NSNumber *)trashVersion:(NSURL *)file{
    NSDate *date=nil;
    if(![self inside:file]||![file.pathExtension.lowercaseString isEqual:@"xml"]||
       [file.lastPathComponent hasPrefix:@"."]||[file.lastPathComponent isEqual:@"~~temp~~.xml"]||
       ![file getResourceValue:&date forKey:NSURLContentModificationDateKey error:nil]||
       !inspectBuild(readBuild(file)))return nil;
    return @((long long)(date.timeIntervalSince1970*1000));
}
- (NSURL *)trashFile:(NSURL *)file modified:(NSNumber *)modified recycle:(BOOL (^)(NSURL *))recycle{
    if(![[self trashVersion:file] isEqual:modified])return nil;
    NSURL *info=infoFile(file);
    struct stat st;
    BOOL annotated=lstat(info.fileSystemRepresentation,&st)==0;
    if(annotated?!S_ISREG(st.st_mode):errno!=ENOENT)return nil;

    // A single directory is one recoverable item, even when the sidecar is hidden.
    NSString *name=file.URLByDeletingPathExtension.lastPathComponent;
    while([name lengthOfBytesUsingEncoding:NSUTF8StringEncoding]>100)
        name=[name substringToIndex:[name rangeOfComposedCharacterSequenceAtIndex:name.length-1].location];
    NSString *label=[NSString stringWithFormat:@"PoB - %@ (%@)",name,[NSUUID.UUID.UUIDString substringToIndex:8]];
    NSURL *folder=[file.URLByDeletingLastPathComponent URLByAppendingPathComponent:label isDirectory:YES];
    if(mkdir(folder.fileSystemRepresentation,0700))return nil;
    NSURL *moved=[folder URLByAppendingPathComponent:file.lastPathComponent];
    BOOL xmlOK=renamex_np(file.fileSystemRepresentation,moved.fileSystemRepresentation,RENAME_EXCL)==0;
    BOOL infoOK=xmlOK&&annotated&&renamex_np(info.fileSystemRepresentation,infoFile(moved).fileSystemRepresentation,RENAME_EXCL)==0;
    if(xmlOK&&(!annotated||infoOK)&&recycle(folder))return file;

    // Never overwrite a concurrent save or recursively delete a failed transfer.
    if(infoOK)renamex_np(infoFile(moved).fileSystemRepresentation,info.fileSystemRepresentation,RENAME_EXCL);
    if(xmlOK)renamex_np(moved.fileSystemRepresentation,file.fileSystemRepresentation,RENAME_EXCL);
    rmdir(folder.fileSystemRepresentation);
    return nil;
}
- (NSString *)importData:(NSData *)data title:(NSString *)name{
    NSDictionary *meta=inspectBuild(data);
    if(!meta)return nil;
    NSCharacterSet *bad=[NSCharacterSet characterSetWithCharactersInString:@"/\\:*?\"<>|"];
    name=[[name componentsSeparatedByCharactersInSet:bad] componentsJoinedByString:@"-"];
    name=[[name componentsSeparatedByCharactersInSet:NSCharacterSet.controlCharacterSet] componentsJoinedByString:@" "];
    name=[name stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@" ."]];
    if(!name.length)name=[NSString stringWithFormat:@"%@ Lv.%@",meta[@"base"],meta[@"level"]];
    while([name lengthOfBytesUsingEncoding:NSUTF8StringEncoding]>210)
        name=[name substringToIndex:[name rangeOfComposedCharacterSequenceAtIndex:name.length-1].location];
    if(![NSFileManager.defaultManager createDirectoryAtURL:_root withIntermediateDirectories:YES attributes:nil error:nil])return nil;
    for(int i=1;i<10000;i++){
        NSString *title=i==1?name:[NSString stringWithFormat:@"%@ (%d)",name,i];
        NSURL *target=[_root URLByAppendingPathComponent:[title stringByAppendingPathExtension:@"xml"]];
        if(![self inside:target])return nil;
        if([target.lastPathComponent isEqual:@"~~temp~~.xml"]||[NSFileManager.defaultManager fileExistsAtPath:infoFile(target).path])continue;
        NSError *err=nil;
        if([data writeToURL:target options:NSDataWritingWithoutOverwriting error:&err])return title;
        if(![err.domain isEqual:NSCocoaErrorDomain]||err.code!=NSFileWriteFileExistsError)return nil;
    }
    return nil;
}
@end
