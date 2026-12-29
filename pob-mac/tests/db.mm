#import "../guide/GuideDB.h"
#include <cassert>
int main(int argc,char** argv){@autoreleasepool{
    NSURL *root=[NSURL fileURLWithPath:@(argv[1]) isDirectory:YES];
    NSURL *home=[root URLByAppendingPathComponent:@"test"];
    auto url=^(NSString *s){return [root URLByAppendingPathComponent:s];};
    NSDictionary *manifest=[NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfURL:url(@"updates.json")] options:0 error:nil];
    GuideDB *old=[GuideDB open:url(@"old.sqlite") verify:YES];assert(old);
    GuideDB *full=[GuideDB open:url(DBName) verify:YES];assert(full);
    NSDictionary *choice=ChooseRelease(manifest,old);
    NSString *patch=choice[@"file"][@"file"];
    assert([patch hasSuffix:@".poe2patch"]);
    assert([ChooseRelease(manifest,nil)[@"file"][@"file"] isEqual:DBName]);
    assert(!ChooseRelease(manifest,full)[@"file"]);
    assert(!ChooseRelease(@{},old));
    assert(![GuideDB install:old.url current:nil directory:home expected:manifest[@"database"]]);
    GuideDB *prior=[GuideDB install:old.url current:nil directory:home expected:old.meta];assert(prior);
    assert(![GuideDB install:url(@"broken.poe2patch") current:prior directory:home expected:manifest[@"database"]]);
    assert([[GuideDB open:prior.url verify:YES].meta isEqual:old.meta]);
    GuideDB *next=[GuideDB install:url(patch) current:prior directory:home expected:manifest[@"database"]];
    assert(next && [next.meta isEqual:full.meta]);
    assert(![GuideDB install:url(patch) current:next directory:home expected:manifest[@"database"]]);
    assert([[next data:@"/api/guide/campaign"] isEqual:[full data:@"/api/guide/campaign"]]);
    assert([[next data:@"/assets/crest.svg"] isEqual:[full data:@"/assets/crest.svg"]]);
    assert(![next data:@"/removed"]);
    puts("PASS macOS release selection, SHA-256 validation, atomic DB install, insert/change/delete, corrupted and repeated patch rejected");
}}
