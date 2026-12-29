#import "../guide/GuideDB.h"
#import "../guide/BuildLibrary.h"
#include <cassert>
int main(int argc,char **argv){@autoreleasepool{
    NSURL *home=[NSURL fileURLWithPath:@(argv[1]) isDirectory:YES];
    auto launch=^BuildLibrary *{
        BuildLibrary *lib=[BuildLibrary new];
        lib.root=[home URLByAppendingPathComponent:@"Builds" isDirectory:YES];
        [lib migrateMetadataFrom:home];
        return lib;
    };
    BuildLibrary *library=launch();
    assert(library.cards.count==0);
    assert(![NSFileManager.defaultManager fileExistsAtPath:[home URLByAppendingPathComponent:@"library-ready.plist"].path]);
    NSData *fixture=[@"<PathOfBuilding2><Build level='18' className='Ranger'/></PathOfBuilding2>" dataUsingEncoding:NSUTF8StringEncoding];
    assert([library importData:fixture title:@"첫 번째"]);
    assert([library importData:fixture title:@"두 번째"]);
    NSArray *cards=[library cards];
    assert(cards.count==2);
    NSURL *one=[library resolve:cards[0][@"id"]],*two=[library resolve:cards[1][@"id"]];
    NSData *xml=readBuild(one);
    assert(([library edit:cards[1][@"id"] fields:@{@"title":@"변경한 빌드",@"editor":@"편집자"}]));
    assert([NSFileManager.defaultManager removeItemAtURL:one error:nil]);
    assert([xml writeToURL:two atomically:YES]);
    library=launch();
    cards=library.cards;
    assert(cards.count==1);
    BOOL edited=NO;
    for(NSDictionary *row in cards){
        assert(!row[@"starter"]&&!row[@"order"]);
        if([[library resolve:row[@"id"]].URLByResolvingSymlinksInPath isEqual:two.URLByResolvingSymlinksInPath]){
            assert([row[@"title"] isEqual:@"변경한 빌드"]&&[row[@"editor"] isEqual:@"편집자"]);
            assert([row[@"stats"] isEqual:inspectBuild(xml)[@"stats"]]);
            edited=YES;
        }
    }
    assert(edited&&[xml isEqual:readBuild(two)]&&!readBuild(one));
    assert(![library importData:decodePoB(@"not valid") title:@"unused"]);
    assert(![library importData:[@"<!DOCTYPE test><PathOfBuilding2/>" dataUsingEncoding:NSUTF8StringEncoding] title:@"bad"]);
    assert([library importData:xml title:@"직접 저장"]);
    assert([[library importData:xml title:@"직접 저장"] isEqual:@"직접 저장 (2)"]);
    cards=library.cards;
    assert(cards.count==3);
    NSArray *personal=[cards filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *row, NSDictionary *bindings){
        return [row[@"fileTitle"] hasPrefix:@"직접 저장"];
    }]];
    assert(personal.count==2);
    NSString *key=personal[0][@"id"];
    NSURL *file=[library resolve:key];
    assert(file && ![library resolve:@"../tmp"]);
    assert(![library edit:key fields:@{@"source":@"file:///local"}]);
    NSDictionary *values=@{@"title":@"나의 빌드",@"league":@"Standard",@"skill":@"주력",@"creator":@"작성자",@"editor":@"편집자",
        @"source":@"https://example.org/",@"note":@"한글 메모"};
    assert([library edit:key fields:values]);
    assert([readBuild(file) isEqual:xml]);
    library=launch();
    BOOL found=NO;
    for(NSDictionary *row in library.cards){
        if(![row[@"title"] isEqual:values[@"title"]])continue;
        for(NSString *field in values)assert([row[field] isEqual:values[field]]);
        found=YES;
    }
    assert(found);
    NSData *sample=[@"<PathOfBuilding2><Build level='23' className='Ranger'/><Import lastLeague='SSF Standard'/></PathOfBuilding2>" dataUsingEncoding:NSUTF8StringEncoding];
    assert([inspectBuild(sample)[@"league"] isEqual:@"SSF Standard"]);
    NSURL *old=[home URLByAppendingPathComponent:@"legacy" isDirectory:YES];
    BuildLibrary *migrated=[BuildLibrary new];
    migrated.root=[old URLByAppendingPathComponent:@"Builds" isDirectory:YES];
    assert([migrated importData:sample title:@"이전"]);
    NSURL *prior=[migrated.root URLByAppendingPathComponent:@"이전.xml"];
    NSDictionary *index=@{@"old":@{@"path":prior.path,@"creator":@"이전 작성자",@"editor":@"편집자",@"league":@"Standard"},
                          @"gone":@{@"path":[migrated.root URLByAppendingPathComponent:@"삭제.xml"].path}};
    assert([index writeToURL:[old URLByAppendingPathComponent:@"starter-index.plist"] atomically:YES]);
    assert([@{@"creator":@"수정한 작성자"} writeToURL:infoFile(prior) atomically:YES]);
    [migrated migrateMetadataFrom:old];
    NSArray *after=migrated.cards;
    assert(after.count==1&&[after[0][@"creator"] isEqual:@"수정한 작성자"]&&[after[0][@"editor"] isEqual:@"편집자"]);
    assert([after[0][@"league"] isEqual:@"SSF Standard"]&&[readBuild(prior) isEqual:sample]);
    assert([NSFileManager.defaultManager removeItemAtURL:prior error:nil]);
    [migrated migrateMetadataFrom:old];
    assert(migrated.cards.count==0);
    for(NSDictionary *row in library.cards){
        if(![row[@"title"] isEqual:values[@"title"]])continue;
        key=row[@"id"];
        NSNumber *modified=row[@"modified"];
        assert(![library trash:key modified:@0 recycle:^BOOL(NSURL *folder){abort();}]);
        assert(![library trash:key modified:modified recycle:^BOOL(NSURL *folder){
            NSURL *moved=[folder URLByAppendingPathComponent:file.lastPathComponent];
            assert([readCard(moved) isEqual:values]&&[readBuild(moved) isEqual:xml]);
            return NO;
        }]);
        assert([readCard(file) isEqual:values]&&[readBuild(file) isEqual:xml]);
        NSURL *bin=[home URLByAppendingPathComponent:@"Bin"];
        assert([library trash:key modified:modified recycle:^BOOL(NSURL *folder){
            return [NSFileManager.defaultManager moveItemAtURL:folder toURL:bin error:nil];
        }]);
        NSURL *recycled=[bin URLByAppendingPathComponent:file.lastPathComponent];
        assert(!readCard(file)&&!readBuild(file)&&[readBuild(recycled) isEqual:xml]&&[readCard(recycled) isEqual:values]);
        assert(![library trash:key modified:modified recycle:^BOOL(NSURL *folder){abort();}]);
    }
    assert(library.cards.count==2);
    for(NSDictionary *row in library.cards){
        NSURL *plain=[library resolve:row[@"id"]];
        if(readCard(plain))continue;
        assert([NSFileManager.defaultManager createSymbolicLinkAtURL:infoFile(plain) withDestinationURL:two error:nil]);
        assert(![library trash:row[@"id"] modified:row[@"modified"] recycle:^BOOL(NSURL *folder){abort();}]);
        assert([NSFileManager.defaultManager removeItemAtURL:infoFile(plain) error:nil]);
        assert([library trash:row[@"id"] modified:row[@"modified"] recycle:^BOOL(NSURL *folder){
            return [NSFileManager.defaultManager moveItemAtURL:folder toURL:[home URLByAppendingPathComponent:@"XML only"] error:nil];
        }]);
    }
    assert(library.cards.count==1&&[readBuild(two) isEqual:xml]);
    puts("PASS paired trash, rollback, missing metadata, symlink and stale card refusal");
    puts("PASS empty first launch, user cards, edits and deletions, duplicate import, invalid data, metadata and legacy migration");
}}
