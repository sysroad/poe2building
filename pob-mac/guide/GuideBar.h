#import <Cocoa/Cocoa.h>
static NSColor *ink(unsigned rgb){
    return [NSColor colorWithSRGBRed:((rgb>>16)&255)/255.0 green:((rgb>>8)&255)/255.0 blue:(rgb&255)/255.0 alpha:1];
}

// This accessory lives on the original GLFW window, above both rendering surfaces.
@interface GuideTab : NSButton
@property BOOL selected;
@property(copy) NSString *symbol;
@end
@implementation GuideTab
- (BOOL)acceptsFirstResponder { return NO; }
- (void)drawRect:(NSRect)dirty {
    NSRect r=self.bounds;
    NSColor *fg=ink(_selected?0xe3bf7c:0xc2c8d0);
    if(_selected||self.highlighted){
        [ink(self.highlighted?0x34353a:0x242322) setFill];
        [[NSBezierPath bezierPathWithRoundedRect:NSInsetRect(r,2,3) xRadius:6 yRadius:6] fill];
    }
    NSImage *symbol=[NSImage imageWithSystemSymbolName:_symbol accessibilityDescription:nil];
    NSDictionary *attrs=@{NSFontAttributeName:[NSFont systemFontOfSize:13 weight:NSFontWeightSemibold],NSForegroundColorAttributeName:fg};
    NSSize s=[self.title sizeWithAttributes:attrs];
    double start=round((r.size.width-s.width-22)/2);
    NSImage *icon=[NSImage imageWithSize:NSMakeSize(16,16) flipped:NO drawingHandler:^BOOL(NSRect dst){
        [symbol drawInRect:dst];
        [fg setFill];NSRectFillUsingOperation(dst,NSCompositingOperationSourceIn);return YES;
    }];
    [icon drawInRect:NSMakeRect(start,(r.size.height-16)/2,16,16) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
    [self.title drawAtPoint:NSMakePoint(start+22,round((r.size.height-s.height)/2)) withAttributes:attrs];
    if(_selected){[fg setFill];NSRectFill(NSMakeRect(12,r.size.height-2,r.size.width-24,2));}
}
@end

@interface GuideBar:NSView
@property NSMutableArray<GuideTab *> *tabs;
@property NSTextField *version;
@end
@implementation GuideBar
- (BOOL)isFlipped{return YES;}
- (void)drawRect:(NSRect)dirty{
    [ink(0x10141a) setFill];NSRectFill(self.bounds);
    [ink(0x30363e) setFill];NSRectFill(NSMakeRect(0,35,self.bounds.size.width,1));
    [@"PoE 2" drawAtPoint:NSMakePoint(19,5) withAttributes:@{NSFontAttributeName:[NSFont fontWithName:@"Georgia-Bold" size:20]?:[NSFont boldSystemFontOfSize:20],NSForegroundColorAttributeName:ink(0xe3bf7c)}];
    [@"BUILDS" drawAtPoint:NSMakePoint(83,11) withAttributes:@{NSFontAttributeName:[NSFont systemFontOfSize:11 weight:NSFontWeightSemibold],NSKernAttributeName:@1.5,NSForegroundColorAttributeName:ink(0xc2c8d0)}];
}
- (void)select:(NSInteger)index{
    for(GuideTab *tab in self.tabs)if(tab.selected!=(index==tab.tag)){
        tab.selected=(index==tab.tag);tab.needsDisplay=YES;
    }
}
- (instancetype)initWithWidth:(CGFloat)width target:(id)target{
    self=[super initWithFrame:NSMakeRect(0,0,width,36)];
    if(!self)return nil;
    self.autoresizingMask=NSViewWidthSizable;
    self.tabs=[NSMutableArray array];
    CGFloat x=157;
    for(NSArray *row in @[@[@"가이드",@"book",@"show:",@98],@[@"PoB 편집기",@"slider.horizontal.3",@"editor:",@125],
        @[@"캐릭터 가져오기",@"person.crop.circle",@"character:",@139],@[@"보관함",@"rectangle.stack",@"library:",@100],@[@"정보 DB",@"externaldrive",@"choose:",@103],
        @[@"업데이트",@"arrow.triangle.2.circlepath",@"update:",@111]]){
        CGFloat w=[row[3] doubleValue];
        GuideTab *t=[[GuideTab alloc] initWithFrame:NSMakeRect(x,0,w,36)];
        t.title=row[0];t.symbol=row[1];t.action=NSSelectorFromString(row[2]);t.target=target;
        t.bordered=NO;t.tag=self.tabs.count;
        [self.tabs addObject:t];[self addSubview:t];x+=w+4;
    }
    self.version=[NSTextField labelWithString:@""];
    self.version.textColor=ink(0x9ba3af);self.version.font=[NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium];
    self.version.alignment=NSTextAlignmentRight;
    [self addSubview:self.version];return self;
}
- (void)layout{
    [super layout];
    CGFloat width=self.bounds.size.width;
    self.version.frame=NSMakeRect(MAX(875,width-275),10,MAX(0,MIN(width-890,255)),16);
    self.version.hidden=width<1070;
}
@end
