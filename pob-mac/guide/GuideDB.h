#import <Foundation/Foundation.h>
#import <sqlite3.h>

static NSString *const DBName=@"PoE2-Guide.sqlite";
static NSString *const AppVersion=@"0.0.1";
@interface GuideDB : NSObject
@property(readonly) NSDictionary *meta;
@property(readonly) NSURL *url;
+ (instancetype)open:(NSURL *)url verify:(BOOL)verify;
- (NSData *)data:(NSString *)path;
+ (GuideDB *)install:(NSURL *)source current:(GuideDB *)current directory:(NSURL *)root expected:(NSDictionary *)expected;
@end
NSString *SHA256(NSData *data);
BOOL ValidVersion(id value);
NSDictionary *ChooseRelease(NSDictionary *manifest,GuideDB *current);
