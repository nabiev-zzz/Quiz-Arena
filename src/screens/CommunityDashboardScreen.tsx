import React,{useMemo,useState} from 'react';
import {Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {LinearGradient} from 'expo-linear-gradient';
import {BlurView} from 'expo-blur';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LocalizedText, LocalizedText as Text} from '../i18n/LocalizedText';
import {useTheme} from '../theme/ThemeContext';
import {getCommunityTokens} from '../theme/communityTokens';
import {CommunityAvatar,CommunityBadge,CommunityCard,CommunityInput,CommunityTag} from '../components/community';
import Snowfall from '../components/Snowfall';
export type CommunitySectionKey='feed'|'clips'|'groups'|'questions'|'library'|'competitions'|'messages'|'mentors'|'marathons'|'portfolio';
type Props={onBack:()=>void;onNavigate:(section:CommunitySectionKey)=>void;onDailyTasks:()=>void;onTutor:()=>void;onDiscoverUsers:()=>void};
const sections:{key:CommunitySectionKey;label:string;icon:keyof typeof Ionicons.glyphMap}[]=[
 {key:'feed',label:'Lenta',icon:'newspaper-outline'},
 {key:'clips',label:'Lavhalar',icon:'play-circle-outline'},
 {key:'groups',label:'Guruhlar',icon:'people-outline'},
 {key:'questions',label:'Savol-javob',icon:'help-circle-outline'},
 {key:'library',label:'Kutubxona',icon:'library-outline'},
 {key:'competitions',label:'Bellashuvlar',icon:'trophy-outline'},
 {key:'messages',label:'Xabarlar',icon:'chatbubble-ellipses-outline'},
 {key:'mentors',label:'Mentorlar',icon:'school-outline'},
 {key:'marathons',label:'Marafonlar',icon:'flag-outline'},
 {key:'portfolio',label:'Portfolio',icon:'briefcase-outline'},
];

export function CommunityBottomNavigation({active,onNavigate}:{active:CommunitySectionKey|'home';onNavigate:(section:CommunitySectionKey|'home')=>void}){
 const {mode,isLiquidGlass}=useTheme();const c=getCommunityTokens(mode, isLiquidGlass).colors;const insets=useSafeAreaInsets();const tabs:[string,keyof typeof Ionicons.glyphMap,CommunitySectionKey|'home'][]=[['Bosh','home-outline','home'],['Lenta','newspaper-outline','feed'],['Lavhalar','play-circle-outline','clips'],['Xabarlar','chatbubble-ellipses-outline','messages'],['Portfolio','briefcase-outline','portfolio']];
 return <View style={[s.bottomBar,{backgroundColor:c.glassFill,borderColor:c.glassBorder,bottom:Math.max(insets.bottom,8),overflow:'hidden'}]}>{isLiquidGlass && Platform.OS !== 'android' ? <BlurView pointerEvents="none" intensity={60} tint={mode} style={StyleSheet.absoluteFill}/>:null}{tabs.map(([label,icon,key])=><Pressable key={label} onPress={()=>onNavigate(key)} accessibilityRole="tab" accessibilityState={{selected:active===key}} style={s.navItem}><View style={[s.navIcon,active===key&&{backgroundColor:c.primarySoft}]}><Ionicons name={icon} size={19} color={active===key?c.primary:c.textMuted}/></View><Text style={[s.navLabel,{color:active===key?c.primary:c.textMuted,fontWeight:active===key?'800':'600'}]}>{label}</Text></Pressable>)}</View>;
}

export default function CommunityDashboardScreen({onBack,onNavigate,onDailyTasks,onTutor,onDiscoverUsers}:Props){
 const {mode,isLiquidGlass}=useTheme();const t=getCommunityTokens(mode, isLiquidGlass);const c=t.colors;const insets=useSafeAreaInsets();const [search,setSearch]=useState('');
 const filtered=useMemo(()=>sections.filter(x=>x.label.toLowerCase().includes(search.trim().toLowerCase())),[search]);
 return <View style={[s.root,{backgroundColor:c.background}]}>
  <Snowfall />
  <ScrollView contentContainerStyle={[s.content,{paddingTop:Math.max(insets.top,10)+8,paddingBottom:112+insets.bottom}]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
   <View style={s.header}><Pressable onPress={onBack} accessibilityLabel="Orqaga" style={[s.iconButton,{backgroundColor:c.surface,borderColor:c.border}]}><Ionicons name="arrow-back" size={19} color={c.text}/></Pressable><View style={{flex:1,minWidth:0}}><Text style={[s.eyebrow,{color:c.primary}]}>ZELQEN CORE</Text><LocalizedText style={[s.title,{color:c.text}]}>Hamjamiyat</LocalizedText></View><Pressable onPress={onDiscoverUsers} accessibilityLabel="Do‘stlarni topish" style={[s.iconButton,{backgroundColor:c.surface,borderColor:c.border}]}><Ionicons name="person-add-outline" size={19} color={c.primary}/></Pressable><Pressable onPress={onTutor} accessibilityLabel="AI Ustoz" style={[s.iconButton,{backgroundColor:c.surface,borderColor:c.border}]}><Ionicons name="sparkles-outline" size={19} color={c.primary}/></Pressable></View>
   <CommunityInput value={search} onChangeText={setSearch} placeholder="Bo‘limni qidirish" returnKeyType="search"/>
   <Pressable onPress={onDailyTasks} style={({pressed})=>[s.heroWrap,{opacity:pressed?.94:1}]}><LinearGradient colors={t.gradients.hero} start={{x:0,y:0}} end={{x:1,y:1}} style={s.hero}><View style={{flex:1}}><Text style={[s.heroEyebrow,{color:c.textMuted}]}>BUGUN</Text><Text style={[s.heroTitle,{color:c.text}]}>Kunlik vazifalaringiz</Text><Text style={[s.heroBody,{color:c.textMuted}]}>Rejangizni davom ettiring.</Text><View style={[s.heroAction,{backgroundColor:c.primary}]}><Text style={[s.heroActionText,{color:'#FFFFFF'}]}>Ko‘rish</Text><Ionicons name="arrow-forward" size={15} color={c.onPrimary}/></View></View><View style={[s.heroOrb,{backgroundColor:c.primarySoft}]}><Ionicons name="rocket-outline" size={31} color={c.primary}/></View></LinearGradient></Pressable>
   <View style={s.sectionHeader}><Text style={[s.sectionTitle,{color:c.text}]}>Bo‘limlar</Text><Text style={[s.count,{color:c.textMuted}]}>{filtered.length}/10</Text></View>
   <View style={s.grid}>{filtered.map(item=><Pressable key={item.key} onPress={()=>onNavigate(item.key)} style={({pressed})=>[s.sectionCard,{backgroundColor:c.surface,borderColor:c.border,opacity:pressed?.86:1}]}><View style={[s.sectionIcon,{backgroundColor:c.primarySoft}]}><Ionicons name={item.icon} size={20} color={c.primary}/></View><View style={{flex:1,minWidth:0}}><Text numberOfLines={2} style={[s.sectionLabel,{color:c.text}]}>{item.label}</Text></View><Ionicons name="chevron-forward" size={15} color={c.textMuted}/></Pressable>)}</View>
   {filtered.length===0?<Text style={[s.noResults,{color:c.textMuted}]}>Mos bo‘lim topilmadi.</Text>:null}
   <View style={s.sectionHeader}><Text style={[s.sectionTitle,{color:c.text}]}>Tavsiya</Text></View>
   <CommunityCard style={s.recommendation}><View style={[s.recommendIcon,{backgroundColor:c.primarySoft}]}><Ionicons name="people-outline" size={20} color={c.primary}/></View><View style={{flex:1,minWidth:0}}><Text style={[s.recommendTitle,{color:c.text}]}>O‘quv guruhiga qo‘shiling</Text><Text numberOfLines={2} style={[s.recommendBody,{color:c.textMuted}]}>Birga o‘rganing va savollarni muhokama qiling.</Text></View><Pressable onPress={()=>onNavigate('groups')} style={s.recommendAction}><Ionicons name="chevron-forward" size={18} color={c.primary}/></Pressable></CommunityCard>
  </ScrollView>
  <CommunityBottomNavigation active="home" onNavigate={key=>key==='home'?onBack():onNavigate(key)}/>
 </View>;
}
export function CommunityCompetitionsScreen({onBack}:{onBack:()=>void}){const {mode,isLiquidGlass}=useTheme();const c=getCommunityTokens(mode, isLiquidGlass).colors;return <View style={[s.competitionRoot,{backgroundColor:c.background}]}><Snowfall /><View style={s.competitionHeader}><Pressable onPress={onBack} style={[s.iconButton,{backgroundColor:c.surface,borderColor:c.border}]}><Ionicons name="arrow-back" size={19} color={c.text}/></Pressable><View style={{flex:1}}><Text style={[s.eyebrow,{color:c.primary}]}>HAMJAMIYAT</Text><Text style={[s.title,{color:c.text}]}>Bellashuvlar</Text></View></View><CommunityCard style={{alignItems:'center',paddingVertical:34}}><View style={[s.sectionIcon,{width:60,height:60,borderRadius:20,backgroundColor:c.goldSurface}]}><Ionicons name="trophy-outline" size={27} color={c.gold}/></View><Text style={[s.sectionTitle,{color:c.text,marginTop:14}]}>Ta’limiy bellashuvlar</Text><Text style={[s.sectionSub,{color:c.textMuted,textAlign:'center',marginTop:8}]}>Bu bo‘lim mavjud Battle rejimidan alohida. Hamjamiyat bellashuvlari e’lon qilinganda shu yerda ko‘rinadi.</Text><CommunityTag label="Alohida bo‘lim" tone="gold"/></CommunityCard></View>}
const s=StyleSheet.create({
 root:{flex:1},content:{paddingHorizontal:14,gap:0},header:{flexDirection:'row',alignItems:'center',gap:10,marginBottom:18},iconButton:{width:42,height:42,borderRadius:14,borderWidth:1,alignItems:'center',justifyContent:'center'},eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1.4},title:{fontSize:24,fontWeight:'800',letterSpacing:-.5,marginTop:2},greeting:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:14},greetingTitle:{fontSize:17,fontWeight:'800',letterSpacing:-.2},greetingSub:{fontSize:12,marginTop:4},
 heroWrap:{marginTop:18,marginBottom:24,borderRadius:24,overflow:'hidden'},hero:{minHeight:150,padding:17,flexDirection:'row',alignItems:'center',gap:8},heroEyebrow:{color:'#D9CEFF',fontSize:11,fontWeight:'800',letterSpacing:1.2},heroTitle:{color:'#FFFFFF',fontSize:20,lineHeight:25,fontWeight:'800',maxWidth:250,marginTop:9},heroBody:{color:'#E5DFFF',fontSize:14,lineHeight:19,marginTop:7,maxWidth:255},heroAction:{alignSelf:'flex-start',minHeight:36,backgroundColor:'#FFFFFF',borderRadius:12,paddingHorizontal:12,flexDirection:'row',alignItems:'center',gap:7,marginTop:14},heroActionText:{color:'#302052',fontSize:13,fontWeight:'800'},heroOrb:{width:52,height:52,borderRadius:18,backgroundColor:'rgba(255,255,255,.15)',alignItems:'center',justifyContent:'center'},
 sectionHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:12,marginTop:2},sectionTitle:{fontSize:17,fontWeight:'800'},sectionSub:{fontSize:13,lineHeight:18,marginTop:3},count:{fontSize:12,fontWeight:'700'},grid:{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'space-between',marginBottom:22},sectionCard:{width:'48%',minHeight:70,borderWidth:1,borderRadius:17,padding:11,flexDirection:'row',alignItems:'center',gap:8},sectionIcon:{width:38,height:38,borderRadius:13,alignItems:'center',justifyContent:'center'},sectionLabel:{fontSize:14,lineHeight:18,fontWeight:'700'},sectionHint:{fontSize:13,lineHeight:17,marginTop:3},noResults:{textAlign:'center',padding:20},recommendation:{flexDirection:'row',alignItems:'center',gap:11,padding:13,marginBottom:9},recommendIcon:{width:42,height:42,borderRadius:14,alignItems:'center',justifyContent:'center'},recommendTitle:{fontSize:14,fontWeight:'800'},recommendBody:{fontSize:14,lineHeight:19,marginTop:3},recommendAction:{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center'},
 bottomBar:{position:'absolute',left:12,right:12,bottom:0,minHeight:66,borderRadius:22,borderWidth:1,flexDirection:'row',alignItems:'center',paddingHorizontal:5,paddingVertical:6},navItem:{flex:1,minWidth:0,minHeight:52,alignItems:'center',justifyContent:'center',gap:3},navIcon:{width:34,height:30,borderRadius:11,alignItems:'center',justifyContent:'center'},navLabel:{fontSize:11},competitionRoot:{flex:1,padding:16},competitionHeader:{flexDirection:'row',alignItems:'center',gap:10,marginBottom:20},
});
