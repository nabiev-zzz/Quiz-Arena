import type { ThemeMode } from './tokens';
const shared = {
 spacing:{xs:4,sm:8,md:12,lg:16,xl:20,'2xl':24,'3xl':32,'4xl':40,'5xl':48},
 radius:{control:12,input:14,card:20,cardLarge:26,sheet:28,pill:999},
 type:{display:{size:32,lineHeight:39,weight:'800',letterSpacing:-0.8},title1:{size:26,lineHeight:32,weight:'800',letterSpacing:-0.6},title2:{size:21,lineHeight:27,weight:'750',letterSpacing:-0.35},headline:{size:17,lineHeight:23,weight:'700',letterSpacing:-0.2},body:{size:15,lineHeight:22,weight:'400',letterSpacing:0},bodySmall:{size:13,lineHeight:19,weight:'400',letterSpacing:0},caption:{size:12,lineHeight:16,weight:'500',letterSpacing:0.1},overline:{size:11,lineHeight:14,weight:'700',letterSpacing:1.1},button:{size:14,lineHeight:18,weight:'700',letterSpacing:0.1},tab:{size:11,lineHeight:14,weight:'650',letterSpacing:0}},
 motion:{fast:140,base:220,slow:320,stagger:45,pressScale:0.97},touchTarget:44,
} as const;
const light={background:'#FFFFFF',backgroundSecondary:'#F5F6F8',surface:'#FFFFFF',surfaceElevated:'#FFFFFF',surfaceTint:'#F2F7FB',border:'rgba(21,32,48,0.08)',divider:'rgba(21,32,48,0.06)',text:'#151A22',textSecondary:'#4C5665',textMuted:'#7C8795',textDisabled:'#9AA9B8',primary:'#247DB8',primaryPressed:'#155B8E',onPrimary:'#FFFFFF',primarySoft:'rgba(36,125,184,0.10)',success:'#258A69',successSurface:'#E4F4EE',warning:'#9A741F',warningSurface:'#FBF3DE',error:'#B4233B',errorSurface:'#FDECEF',info:'#347EA9',infoSurface:'#E7F2FA',gold:'#9A741F',goldSurface:'#FBF3DE',overlay:'rgba(8,19,33,0.42)',glassFill:'rgba(255,255,255,0.86)',glassBorder:'rgba(52,126,169,0.16)',input:'#FBFDFF',disabled:'#E3EAF1'} as const;
const dark={background:'#000000',backgroundSecondary:'#0B0C0F',surface:'#111318',surfaceElevated:'#191C22',surfaceTint:'#20242C',border:'rgba(255,255,255,0.07)',divider:'rgba(255,255,255,0.06)',text:'#F5F7FA',textSecondary:'#B8C0CC',textMuted:'#818A98',textDisabled:'#65707D',primary:'#8BCBFF',primaryPressed:'#4A9BD8',onPrimary:'#071521',primarySoft:'rgba(139,203,255,0.12)',success:'#78D6B0',successSurface:'#173B36',warning:'#D4AF37',warningSurface:'#3A321D',error:'#FF8799',errorSurface:'#3C202B',info:'#B6D4E8',infoSurface:'#18344D',gold:'#D4AF37',goldSurface:'#3A321D',overlay:'rgba(5,11,23,0.82)',glassFill:'rgba(21,36,59,0.90)',glassBorder:'rgba(182,212,232,0.20)',input:'#101D32',disabled:'#34465B'} as const;
export const communityTokens={
 light:{...shared,colors:light,shadows:{card:{color:'#26384B',opacity:0.07,radius:18,offset:{width:0,height:7},elevation:3},raised:{color:'#26384B',opacity:0.11,radius:24,offset:{width:0,height:10},elevation:5}},gradients:{hero:['#F5F6F8','#DCEFFA'] as const}},
 dark:{...shared,colors:dark,shadows:{card:{color:'#000000',opacity:0.18,radius:16,offset:{width:0,height:6},elevation:2},raised:{color:'#000000',opacity:0.26,radius:20,offset:{width:0,height:9},elevation:4}},gradients:{hero:['#111318','#1C344A'] as const}},
} as const;
export type CommunityTheme=(typeof communityTokens)[ThemeMode];
export type CommunityColors=CommunityTheme['colors'];


export function getCommunityTokens(mode: ThemeMode, isLiquidGlass: boolean): CommunityTheme {
 const base = communityTokens[mode];
 if (!isLiquidGlass) return base;
 const glassColors = mode === 'dark'
  ? {
    ...base.colors,
    surface: 'rgba(17,19,24,0.78)',
    surfaceElevated: 'rgba(25,28,34,0.88)',
    surfaceTint: 'rgba(32,36,44,0.72)',
    border: 'rgba(255,255,255,0.12)',
    divider: 'rgba(190,216,239,0.14)',
    glassFill: 'rgba(17,19,24,0.76)',
    glassBorder: 'rgba(255,255,255,0.14)',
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
