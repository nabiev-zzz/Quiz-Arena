import type { ThemeMode } from './tokens';
const shared = {
 spacing:{xs:4,sm:8,md:12,lg:16,xl:20,'2xl':24,'3xl':32,'4xl':40,'5xl':48},
 radius:{control:12,input:14,card:20,cardLarge:26,sheet:28,pill:999},
 type:{display:{size:32,lineHeight:39,weight:'800',letterSpacing:-0.8},title1:{size:26,lineHeight:32,weight:'800',letterSpacing:-0.6},title2:{size:21,lineHeight:27,weight:'750',letterSpacing:-0.35},headline:{size:17,lineHeight:23,weight:'700',letterSpacing:-0.2},body:{size:15,lineHeight:22,weight:'400',letterSpacing:0},bodySmall:{size:13,lineHeight:19,weight:'400',letterSpacing:0},caption:{size:12,lineHeight:16,weight:'500',letterSpacing:0.1},overline:{size:11,lineHeight:14,weight:'700',letterSpacing:1.1},button:{size:14,lineHeight:18,weight:'700',letterSpacing:0.1},tab:{size:11,lineHeight:14,weight:'650',letterSpacing:0}},
 motion:{fast:140,base:220,slow:320,stagger:45,pressScale:0.97},touchTarget:44,
} as const;
const light={background:'#F2F7FC',backgroundSecondary:'#E7F0F8',surface:'#FFFFFF',surfaceElevated:'#FFFFFF',surfaceTint:'#EAF4FB',border:'#D8E5F0',divider:'#E7EFF6',text:'#172638',textSecondary:'#4F6277',textMuted:'#74879A',textDisabled:'#9AA9B8',primary:'#347EA9',primaryPressed:'#245D80',onPrimary:'#FFFFFF',primarySoft:'#E5F2FA',success:'#258A69',successSurface:'#E4F4EE',warning:'#9A741F',warningSurface:'#FBF3DE',error:'#B4233B',errorSurface:'#FDECEF',info:'#347EA9',infoSurface:'#E7F2FA',gold:'#9A741F',goldSurface:'#FBF3DE',overlay:'rgba(8,19,33,0.42)',glassFill:'rgba(255,255,255,0.86)',glassBorder:'rgba(52,126,169,0.16)',input:'#FBFDFF',disabled:'#E3EAF1'} as const;
const dark={background:'#0B1325',backgroundSecondary:'#101D32',surface:'#15243B',surfaceElevated:'#1B2D46',surfaceTint:'#203650',border:'#30465F',divider:'#263C55',text:'#F4F8FC',textSecondary:'#C4D0DD',textMuted:'#8FA2B8',textDisabled:'#657A91',primary:'#B6D4E8',primaryPressed:'#789EBB',onPrimary:'#092035',primarySoft:'#1C344B',success:'#78D6B0',successSurface:'#173B36',warning:'#D4AF37',warningSurface:'#3A321D',error:'#FF8799',errorSurface:'#3C202B',info:'#B6D4E8',infoSurface:'#18344D',gold:'#D4AF37',goldSurface:'#3A321D',overlay:'rgba(5,11,23,0.82)',glassFill:'rgba(21,36,59,0.90)',glassBorder:'rgba(182,212,232,0.20)',input:'#101D32',disabled:'#34465B'} as const;
export const communityTokens={
 light:{...shared,colors:light,shadows:{card:{color:'#26384B',opacity:0.07,radius:18,offset:{width:0,height:7},elevation:3},raised:{color:'#26384B',opacity:0.11,radius:24,offset:{width:0,height:10},elevation:5}},gradients:{hero:['#365E7B','#B6D4E8'] as const}},
 dark:{...shared,colors:dark,shadows:{card:{color:'#000000',opacity:0.18,radius:16,offset:{width:0,height:6},elevation:2},raised:{color:'#000000',opacity:0.26,radius:20,offset:{width:0,height:9},elevation:4}},gradients:{hero:['#15243B','#789EBB'] as const}},
} as const;
export type CommunityTheme=(typeof communityTokens)[ThemeMode];
export type CommunityColors=CommunityTheme['colors'];


export function getCommunityTokens(mode: ThemeMode, isLiquidGlass: boolean): CommunityTheme {
 const base = communityTokens[mode];
 if (!isLiquidGlass) return base;
 const glassColors = mode === 'dark'
  ? {
    ...base.colors,
    surface: 'rgba(24,38,58,0.46)',
    surfaceElevated: 'rgba(31,48,72,0.60)',
    surfaceTint: 'rgba(42,62,86,0.38)',
    border: 'rgba(190,216,239,0.18)',
    divider: 'rgba(190,216,239,0.14)',
    glassFill: 'rgba(19,32,51,0.38)',
    glassBorder: 'rgba(210,230,248,0.28)',
    input: 'rgba(16,29,47,0.48)',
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
    ? ['rgba(21,36,59,0.82)', 'rgba(120,158,187,0.58)'] as const
    : ['rgba(54,94,123,0.70)', 'rgba(182,212,232,0.52)'] as const,
  },
 } as unknown as CommunityTheme;
}
