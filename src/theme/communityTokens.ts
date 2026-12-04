import type { ThemeMode } from './tokens';
const shared = {
 spacing:{xs:4,sm:8,md:12,lg:16,xl:20,'2xl':24,'3xl':32,'4xl':40,'5xl':48},
 radius:{control:12,input:14,card:20,cardLarge:26,sheet:28,pill:999},
 type:{display:{size:32,lineHeight:39,weight:'800',letterSpacing:-0.8},title1:{size:26,lineHeight:32,weight:'800',letterSpacing:-0.6},title2:{size:21,lineHeight:27,weight:'750',letterSpacing:-0.35},headline:{size:17,lineHeight:23,weight:'700',letterSpacing:-0.2},body:{size:15,lineHeight:22,weight:'400',letterSpacing:0},bodySmall:{size:13,lineHeight:19,weight:'400',letterSpacing:0},caption:{size:12,lineHeight:16,weight:'500',letterSpacing:0.1},overline:{size:12,lineHeight:16,weight:'700',letterSpacing:1.1},button:{size:14,lineHeight:18,weight:'700',letterSpacing:0.1},tab:{size:12,lineHeight:16,weight:'650',letterSpacing:0}},
 motion:{fast:140,base:220,slow:320,stagger:45,pressScale:0.97},touchTarget:44,
 publicProfile:{
  spacing:{screen:20,xs:4,sm:8,md:12,lg:16,xl:20,'2xl':24,'3xl':32},
  radius:{control:12,card:20,hero:24,pill:999,sheet:24},
  size:{back:42,avatar:100,avatarRing:3,avatarGap:3,button:48,statIcon:36,statIconGlyph:20,statValue:24,section:20,body:14,caption:12,title:24,rankIcon:48},
  type:{xs:12,sm:14,md:16,lg:20,xl:24,avatar:36},
  motion:{fast:160,base:260,stagger:40,pressScale:0.97,entranceOffset:8,avatarScaleFrom:0.9,collapseStart:72,collapseEnd:132,headerOffset:7,parallaxEnd:220,parallaxOffset:13},
  colors:{
   screenGradient:['#102B49','#123B63','#0B2540'] as const,
   screenBase:'#07111F',sheetSurface:'#102139',onAccent:'#FFFFFF',decoration:'#F3C96A',
   avatarRingGradient:['#8BCBFF','#477FB7','#27516F'] as const,
   surface:'#102139',
   surfaceRaised:'#142943',
   border:'rgba(255,255,255,0.08)',
   divider:'rgba(255,255,255,0.10)',
   primary:'#8BCBFF',
   primaryDeep:'#174E78',
   primarySoft:'rgba(139,203,255,0.14)',
   secondarySurface:'rgba(255,255,255,0.055)',
   secondaryBorder:'rgba(255,255,255,0.12)',
   textPrimary:'rgba(255,255,255,0.96)',
   textSecondary:'rgba(255,255,255,0.66)',
   textTertiary:'rgba(255,255,255,0.46)',
   xp:'#65D6B0',
   level:'#8BCBFF',
   rp:'#C3A6FF',
   bronze:'#D69A62',
   bronzeSurface:'rgba(214,154,98,0.14)',
   emptySurface:'rgba(255,255,255,0.025)',
   overlay:'rgba(2,8,18,0.72)',
   shimmerA:'rgba(255,255,255,0.035)',
   shimmerB:'rgba(255,255,255,0.095)',
   avatarGradients:[
    ['#17466A','#287F91'] as const,
    ['#43316F','#245A7A'] as const,
    ['#285C55','#24466E'] as const,
    ['#70415B','#3D4778'] as const,
    ['#5C4B2B','#385D68'] as const,
    ['#344C75','#55417C'] as const,
   ] as const,
  },
 },
 notifications:{
  radius:{card:24,icon:17,header:15,modal:26,pill:999},
  spacing:{screen:16,cardPadding:15,cardGap:11,headerGap:9,listTop:12,bottom:28,detailPadding:18,modalInset:20,detailHeaderBottom:12,detailContentBottom:16,detailButtonTop:8},
  size:{headerAction:42,icon:48,tileExtraSmall:32,tileSmall:36,tileMedium:44,tileLarge:56,progressHeight:7},
  type:{
   title:{size:22,lineHeight:27,weight:'800',letterSpacing:-0.45},
   subtitle:{size:13,lineHeight:18,weight:'400'},
   rowTitle:{size:16,lineHeight:21,weight:'700'},
   body:{size:14,lineHeight:20,weight:'400'},
   chip:{size:12,lineHeight:14,weight:'700',letterSpacing:0.65},
   caption:{size:12,lineHeight:16,weight:'500'},
   detailTitle:{size:19,lineHeight:27,weight:'800'},
   detailBody:{size:14,lineHeight:23,weight:'400'},
   button:{size:13,lineHeight:16,weight:'800'},
   overline:{size:12,lineHeight:16,weight:'800',letterSpacing:0.9},
  },
  motion:{press:135,entrance:280,stagger:36,pressScale:0.98},
  colors:{
   screenGradient:['#102B49','#123B63','#0B2540'] as const,
   cardGradient:['rgba(255,255,255,0.10)','rgba(255,255,255,0.035)'] as const,
   cardSurface:'rgba(22,48,76,0.76)',
   cardBorder:'rgba(205,228,250,0.16)',
   cardPressed:'rgba(43,79,116,0.88)',
   ripple:'rgba(180,215,245,0.12)',
   headerSurface:'rgba(10,28,48,0.92)',
   headerButton:'rgba(255,255,255,0.09)',
   headerBorder:'rgba(205,228,250,0.16)',
   headerAccent:'#8BCBFF',
   headerAccentSurface:'rgba(139,203,255,0.11)',
   headerAccentBorder:'rgba(139,203,255,0.24)',
   headerShadow:['rgba(0,0,0,0.16)','rgba(0,0,0,0)'] as const,
   privateAccent:'#A995FF',
   publicAccent:'#42B99B',
   privateIcon:'rgba(139,107,232,0.16)',
   publicIcon:'rgba(45,155,131,0.16)',
   privateChip:'rgba(139,107,232,0.15)',
   publicChip:'rgba(45,155,131,0.15)',
   chevron:'rgba(190,210,230,0.48)',
   overlay:'rgba(0,0,0,0.68)',
   onAccent:'#FFFFFF',
  },
 },
} as const;
const light={background:'#FFFFFF',backgroundSecondary:'#F5F6F8',surface:'#FFFFFF',surfaceElevated:'#FFFFFF',surfaceTint:'#F2F7FB',border:'rgba(21,32,48,0.08)',divider:'rgba(21,32,48,0.06)',text:'#151A22',textSecondary:'#4C5665',textMuted:'#7C8795',textDisabled:'#9AA9B8',primary:'#247DB8',primaryPressed:'#155B8E',onPrimary:'#FFFFFF',primarySoft:'rgba(36,125,184,0.10)',success:'#258A69',successSurface:'#E4F4EE',warning:'#9A741F',warningSurface:'#FBF3DE',error:'#B4233B',errorSurface:'#FDECEF',info:'#347EA9',infoSurface:'#E7F2FA',gold:'#9A741F',goldSurface:'#FBF3DE',overlay:'rgba(8,19,33,0.42)',glassFill:'#FFFFFF',glassBorder:'rgba(21,32,48,0.08)',input:'#FBFDFF',disabled:'#E3EAF1'} as const;
const dark={background:'#07111F',backgroundSecondary:'#0B1930',surface:'#102139',surfaceElevated:'#142943',surfaceTint:'#193451',border:'rgba(255,255,255,0.085)',divider:'rgba(255,255,255,0.06)',text:'#F5F7FA',textSecondary:'#B8C0CC',textMuted:'#818A98',textDisabled:'#65707D',primary:'#8BCBFF',primaryPressed:'#4A9BD8',onPrimary:'#071521',primarySoft:'rgba(139,203,255,0.12)',success:'#78D6B0',successSurface:'#173B36',warning:'#D4AF37',warningSurface:'#3A321D',error:'#FF8799',errorSurface:'#3C202B',info:'#B6D4E8',infoSurface:'#18344D',gold:'#D4AF37',goldSurface:'#3A321D',overlay:'rgba(5,11,23,0.82)',glassFill:'rgba(16,31,51,0.94)',glassBorder:'rgba(255,255,255,0.07)',input:'#101D32',disabled:'#34465B'} as const;
export const communityTokens={
 light:{...shared,colors:light,shadows:{card:{color:'#26384B',opacity:0.07,radius:18,offset:{width:0,height:7},elevation:3},raised:{color:'#26384B',opacity:0.11,radius:24,offset:{width:0,height:10},elevation:5}},gradients:{hero:['#F5F6F8','#DCEFFA'] as const}},
 dark:{...shared,colors:dark,shadows:{card:{color:'#000000',opacity:0.18,radius:16,offset:{width:0,height:6},elevation:2},raised:{color:'#000000',opacity:0.26,radius:20,offset:{width:0,height:9},elevation:4}},gradients:{hero:['#07111F','#0B1930','#091426'] as const}},
} as const;
export type CommunityTheme=(typeof communityTokens)[ThemeMode];
export type CommunityColors=CommunityTheme['colors'];


export function getCommunityTokens(mode: ThemeMode, isLiquidGlass: boolean): CommunityTheme {
 const base = communityTokens[mode];
 if (!isLiquidGlass) return base;
 const glassColors = mode === 'dark'
  ? {
    ...base.colors,
    surface: 'rgba(16,31,51,0.78)',
    surfaceElevated: 'rgba(20,41,67,0.90)',
    surfaceTint: 'rgba(25,52,81,0.78)',
    border: 'rgba(255,255,255,0.12)',
    divider: 'rgba(190,216,239,0.14)',
    glassFill: 'rgba(16,31,51,0.80)',
    glassBorder: 'rgba(255,255,255,0.14)',
    input: 'rgba(16,31,51,0.72)',
    overlay: 'rgba(5,11,23,0.64)',
  }
  : {
    ...base.colors,
    surface: 'rgba(255,255,255,0.48)',
    surfaceElevated: 'rgba(255,255,255,0.64)',
    surfaceTint: 'rgba(255,255,255,0.34)',
    border: 'rgba(255,255,255,0.50)',
    divider: 'rgba(255,255,255,0.34)',
    glassFill: 'rgba(255,255,255,0.36)',
    glassBorder: 'rgba(255,255,255,0.82)',
    input: 'rgba(255,255,255,0.42)',
    overlay: 'rgba(8,19,33,0.34)',
  };
 return {
  ...base,
  colors: glassColors,
  gradients: {
   ...base.gradients,
   hero: mode === 'dark'
    ? ['rgba(17,19,24,0.94)', 'rgba(28,52,74,0.82)'] as const
    : ['rgba(245,246,248,0.96)', 'rgba(220,239,250,0.88)'] as const,
  },
 } as unknown as CommunityTheme;
}
