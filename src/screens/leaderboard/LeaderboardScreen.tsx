import { LocalizedText } from '../../i18n/LocalizedText';
import React, { useMemo, useState } from 'react';
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated';
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import type { BattleLeaderboardEntry } from '../../services/battleService';
import ProfileEffect from '../../components/ProfileEffect';
import { RankBadge3D } from '../../components/RankBadge3D';

interface Props { leaderboard: BattleLeaderboardEntry[]; currentUserId?: string; loading?: boolean; error?: string; onRefresh?: () => void; }
const medals = ['trophy', 'medal', 'ribbon'] as const;
const medalColors = ['#F5C451', '#BFC8D8', '#D99A70'] as const;

export default function LeaderboardScreen({ leaderboard, currentUserId, loading = false, error = '', onRefresh }: Props) {
  const { tokens } = useTheme();
  const c = tokens.colors;
  const s = makeStyles(c);
  const [refreshing, setRefreshing] = useState(false);
  const users = useMemo(() => [...leaderboard].sort((a,b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || (b.rankPoints ?? 0) - (a.rankPoints ?? 0)), [leaderboard]);
  const myPosition = users.findIndex((entry) => Boolean(currentUserId && entry.userId === currentUserId));
  const myEntry = myPosition >= 0 ? users[myPosition] : undefined;
  const refresh = async () => { if (!onRefresh || refreshing) return; setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } };
  const avatarFrameStyle = (frame?: string | null) => frame === 'aurora' ? { borderColor: '#A78BFA', borderWidth: 3 } : frame === 'royal' ? { borderColor: '#EFCB78', borderWidth: 3 } : frame === 'ocean' ? { borderColor: '#60A5FA', borderWidth: 3 } : frame === 'neon3d' ? { borderColor: '#D8B4FE', borderWidth: 4, shadowColor: '#A855F7', shadowOpacity: 1, shadowRadius: 10, elevation: 8 } : frame === 'inferno3d' ? { borderColor: '#FDBA74', borderWidth: 4, shadowColor: '#F97316', shadowOpacity: 1, shadowRadius: 10, elevation: 8 } : frame === 'frost3d' ? { borderColor: '#BAE6FD', borderWidth: 4, shadowColor: '#38BDF8', shadowOpacity: 1, shadowRadius: 10, elevation: 8 } : frame === 'galaxy3d' ? { borderColor: '#C4B5FD', borderWidth: 4, shadowColor: '#818CF8', shadowOpacity: 1, shadowRadius: 10, elevation: 8 } : undefined;

  const playerRow = (p: BattleLeaderboardEntry, i: number) => {
    const mine = Boolean(currentUserId && p.userId === currentUserId);
    const name = p.displayName || p.username || 'Bilimdon';
    return <View key={p.userId} style={[s.row, mine && s.myRow]}>
      <View style={[s.place, i < 3 && { backgroundColor: medalColors[i] + '20' }]}>
        {i < 3 ? <Ionicons name={medals[i]} size={17} color={medalColors[i]} /> : <LocalizedText style={s.placeText}>{i + 1}</LocalizedText>}
      </View>
      <ProfileEffect value={p.profileFrame} variant="compact" style={s.rowEffect}>
        <View style={[s.avatar, avatarFrameStyle(p.profileFrame), mine && s.myAvatar]}>
          {p.avatarUrl ? <Image source={{ uri: p.avatarUrl }} style={s.rowAvatarImage} /> : <LocalizedText style={s.avatarText}>{name.trim().charAt(0).toLocaleUpperCase()}</LocalizedText>}
          {p.avatarDecoration ? <View style={s.avatarDecorationBadge}><Ionicons name={p.avatarDecoration === 'crown' ? 'ribbon' : p.avatarDecoration === 'laurel' ? 'leaf' : 'sparkles'} size={10} color="#F3C96A" /></View> : null}
        </View>
      </ProfileEffect>
      <View style={s.identity}>
        <View style={s.nameLine}><LocalizedText numberOfLines={1} style={[s.name, mine && s.myName]}>{mine ? 'Siz' : name}</LocalizedText>{mine && <View style={s.you}><LocalizedText style={s.youText}>SIZ</LocalizedText></View>}</View>
        <View style={s.metaLine}><RankBadge3D tier={p.rankTier} compact /><LocalizedText numberOfLines={1} style={s.meta}>{p.rankTier || 'Bronze'} · {p.wins ?? 0} g‘alaba</LocalizedText></View>
      </View>
      <View style={s.points}><LocalizedText style={s.pointsValue}>{(p.rankPoints ?? 0).toLocaleString('uz-UZ')}</LocalizedText><LocalizedText style={s.pointsLabel}>RP</LocalizedText></View>
    </View>;
  };
  return <View style={s.root}>
    <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />}>
      <View style={s.header}>
        <View style={s.headerIcon}><Ionicons name="trophy" size={23} color={c.primaryLight} /></View>
        <View style={s.headerCopy}>
          <LocalizedText style={s.eyebrow}>ZukkoLab  /  NATIJALAR</LocalizedText>
          <LocalizedText style={s.title}>Reyting</LocalizedText>
          <LocalizedText style={s.subtitle}>Eng kuchli bilimdonlar va ularning natijalari</LocalizedText>
        </View>
      </View>
      <View style={s.summary}>
        <View style={s.summaryIcon}><Ionicons name="podium-outline" size={21} color="#F5C451" /></View>
        <View style={s.summaryCopy}><LocalizedText style={s.summaryTitle}>Battle reytingi</LocalizedText><LocalizedText style={s.summaryText}>O‘rinlar rank ochkolari bo‘yicha belgilanadi</LocalizedText></View>
        <LocalizedText style={s.total}>{users.length}</LocalizedText>
      </View>
      {myEntry && <Animated.View accessibilityLabel={`Sizning natijangiz: ${myEntry.rank ?? myPosition + 1}-o‘rin, ${myEntry.rankPoints ?? 0} RP, ${myEntry.rankTier || "Bronze"} ligasi, ${myEntry.wins ?? 0} g‘alaba`} entering={FadeInUp.duration(360)} style={s.myStanding}>
        <View style={s.myStandingTop}>
          <View style={s.myStandingIcon}><Ionicons name="person" size={17} color={c.primaryLight} /></View>
          <View style={s.myStandingCopy}>
            <LocalizedText style={s.myStandingEyebrow}>SIZNING NATIJANGIZ</LocalizedText>
            <LocalizedText style={s.myStandingName} numberOfLines={1}>{myEntry.displayName || myEntry.username || 'Siz'}</LocalizedText>
          </View>
          <View style={s.myStandingPlace}><LocalizedText style={s.myStandingPlaceValue}>#{myEntry.rank ?? myPosition + 1}</LocalizedText><LocalizedText style={s.myStandingPlaceLabel}>O‘RIN</LocalizedText></View>
        </View>
        <View style={s.myStandingStats}>
          <View style={s.myStandingStat}><LocalizedText style={s.myStandingValue}>{(myEntry.rankPoints ?? 0).toLocaleString('uz-UZ')}</LocalizedText><LocalizedText style={s.myStandingLabel}>RP</LocalizedText></View>
          <View style={s.myStandingDivider} />
          <View style={s.myStandingStat}><LocalizedText style={s.myStandingValue}>{myEntry.rankTier || 'Bronze'}</LocalizedText><LocalizedText style={s.myStandingLabel}>LIGA</LocalizedText></View>
          <View style={s.myStandingDivider} />
          <View style={s.myStandingStat}><LocalizedText style={s.myStandingValue}>{myEntry.wins ?? 0}</LocalizedText><LocalizedText style={s.myStandingLabel}>G‘ALABA</LocalizedText></View>
        </View>
      </Animated.View>}
      {users.length > 0 && <>
        <View style={s.section}><LocalizedText style={s.sectionTitle}>TOP 3 BILIMDON</LocalizedText><LocalizedText style={s.sectionMeta}>Peshqadamlar</LocalizedText></View>
        <View style={s.topThree}>{[users[1], users[0], users[2]].map((p,i) => {
          if (!p) return <View key={`empty-${i}`} style={s.topCard} />;
          const place = [2, 1, 3][i];
          const name = p.displayName || p.username || 'Bilimdon';
          return <Animated.View entering={ZoomIn.delay(i * 90).springify()} key={p.userId} style={[s.topCard, place === 1 && s.topFirst, place === 2 && s.topSecond, place === 3 && s.topThird]}>
            <Ionicons name={medals[place - 1]} size={22} color={medalColors[place - 1]} />
            <ProfileEffect value={p.profileFrame} variant="compact" style={s.topEffect}>
              <View style={[s.topAvatar, avatarFrameStyle(p.profileFrame), { borderColor: medalColors[place - 1] }]}>
                {p.avatarUrl ? <Image source={{ uri: p.avatarUrl }} style={s.topAvatarImage} /> : <LocalizedText style={s.topAvatarText}>{name.trim().charAt(0).toLocaleUpperCase()}</LocalizedText>}
                {p.avatarDecoration ? <View style={s.topDecorationBadge}><Ionicons name={p.avatarDecoration === 'crown' ? 'ribbon' : p.avatarDecoration === 'laurel' ? 'leaf' : 'sparkles'} size={10} color="#F3C96A" /></View> : null}
              </View>
            </ProfileEffect>
            <LocalizedText numberOfLines={1} style={s.topName}>{name}</LocalizedText>
            <LocalizedText style={s.topPoints}>{(p.rankPoints ?? 0).toLocaleString('uz-UZ')} RP</LocalizedText>
            <LocalizedText style={[s.topPlace,{color:medalColors[place - 1]}]}>{place}-O‘RIN</LocalizedText>
          </Animated.View>;
        })}</View>
      </>}
      <View style={s.section}><LocalizedText style={s.sectionTitle}>TO‘LIQ REYTING</LocalizedText><LocalizedText style={s.sectionMeta}>{users.length} ishtirokchi</LocalizedText></View>
      {loading && users.length === 0 ? <View style={s.state}><ActivityIndicator color={c.primary} size="large" /><LocalizedText style={s.stateText}>Reyting yuklanmoqda...</LocalizedText></View>
      : error ? <View style={s.state}><Ionicons name="cloud-offline-outline" size={26} color={c.textMuted} /><LocalizedText style={s.stateText}>{error}</LocalizedText></View>
      : users.length === 0 ? <View style={s.state}><Ionicons name="trophy-outline" size={28} color={c.textMuted} /><LocalizedText style={s.stateText}>Hozircha reytingda ishtirokchilar yo‘q. Birinchi bo‘lib Battle o‘ynang!</LocalizedText></View>
      : <View style={s.list}>{users.map(playerRow)}</View>}
      <View style={s.footer}><Ionicons name="information-circle-outline" size={16} color={c.textMuted} /><LocalizedText style={s.footerText}>Natijalar serverdagi Battle reytingidan olinadi. Pastga tortib yangilashingiz mumkin.</LocalizedText></View>
    </ScrollView>
  </View>;
}

function makeStyles(c: ReturnType<typeof useTheme>['tokens']['colors']) {
 return StyleSheet.create({
  root:{flex:1,width:'100%',backgroundColor:'transparent'},scroll:{flex:1,width:'100%'},
  content:{width:'100%',paddingHorizontal:16,paddingTop:18,paddingBottom:142},
  header:{flexDirection:'row',alignItems:'center',gap:11,marginBottom:20},headerIcon:{width:50,height:50,borderRadius:18,backgroundColor:c.primary+'18',alignItems:'center',justifyContent:'center'},headerCopy:{flex:1,minWidth:0},
  eyebrow:{color:c.primary,fontSize: 12,fontWeight:'900',letterSpacing:1.6,marginBottom:5},title:{color:c.text,fontSize:29,lineHeight:35,fontWeight:'900',letterSpacing:-.7},subtitle:{color:c.textMuted,fontSize:12,lineHeight:18,marginTop:3},
  summary:{width:'100%',minHeight:78,borderRadius:23,paddingHorizontal:14,paddingVertical:14,flexDirection:'row',alignItems:'center',gap:12,backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder},summaryIcon:{width:42,height:42,borderRadius:12,backgroundColor:c.warningSurface,alignItems:'center',justifyContent:'center'},summaryCopy:{flex:1,minWidth:0},summaryTitle:{color:c.text,fontSize:14,fontWeight:'900'},summaryText:{color:c.textMuted,fontSize: 12,lineHeight:15,marginTop:4},total:{color:c.text,fontSize:21,fontWeight:'900'},
  section:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:25,marginBottom:12},sectionTitle:{color:c.textMuted,fontSize: 12,fontWeight:'900',letterSpacing:1.1},sectionMeta:{color:c.textMuted,fontSize: 12,fontWeight:'700'},
  topThree:{width:'100%',flexDirection:'row',gap:7,alignItems:'stretch'},topCard:{flex:1,minWidth:0,minHeight:164,borderRadius:23,paddingHorizontal:5,paddingVertical:14,alignItems:'center',justifyContent:'center',backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder},topFirst:{minHeight:176,borderColor:c.primary,backgroundColor:c.surfaceElevated,transform:[{translateY:-7}]},topSecond:{marginTop:10},topThird:{marginTop:16},topEffect:{width:58,height:58,alignItems:'center',justifyContent:'center',marginTop:6},topAvatar:{width:43,height:43,borderRadius:22,borderWidth:2,backgroundColor:c.surfaceElevated,alignItems:'center',justifyContent:'center',overflow:'visible'},topAvatarImage:{width:'100%',height:'100%',borderRadius:22},topDecorationBadge:{position:'absolute',right:-4,bottom:-3,width:19,height:19,borderRadius:10,alignItems:'center',justifyContent:'center',backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder,zIndex:2},topAvatarText:{color:c.text,fontSize:17,fontWeight:'900'},topName:{color:c.text,fontSize: 12,fontWeight:'800',marginTop:8,maxWidth:'100%',textAlign:'center'},topPoints:{color:c.text,fontSize: 12,fontWeight:'900',marginTop:4},topPlace:{fontSize: 12,fontWeight:'900',letterSpacing:.8,marginTop:5},
  list:{width:'100%',gap:9},myStanding:{width:'100%',marginTop:14,borderRadius:22,padding:14,backgroundColor:c.surfaceElevated,borderWidth:1,borderColor:c.primary+'75'},myStandingTop:{flexDirection:'row',alignItems:'center',gap:10},myStandingIcon:{width:36,height:36,borderRadius:12,backgroundColor:c.primary+'20',alignItems:'center',justifyContent:'center'},myStandingCopy:{flex:1,minWidth:0},myStandingEyebrow:{color:c.primary,fontSize: 12,fontWeight:'900',letterSpacing:1.2},myStandingName:{color:c.text,fontSize:13,fontWeight:'900',marginTop:3},myStandingPlace:{alignItems:'flex-end'},myStandingPlaceValue:{color:c.primaryLight,fontSize:21,fontWeight:'900'},myStandingPlaceLabel:{color:c.textMuted,fontSize: 12,fontWeight:'900',letterSpacing:1},myStandingStats:{flexDirection:'row',alignItems:'center',justifyContent:'space-around',marginTop:13,paddingTop:12,borderTopWidth:1,borderTopColor:c.glassBorder},myStandingStat:{flex:1,alignItems:'center',gap:3},myStandingValue:{color:c.text,fontSize:13,fontWeight:'900'},myStandingLabel:{color:c.textMuted,fontSize: 12,fontWeight:'800',letterSpacing:.8},myStandingDivider:{width:1,height:25,backgroundColor:c.glassBorder},
  row:{width:'100%',minHeight:82,borderRadius:21,paddingHorizontal:11,paddingVertical:12,flexDirection:'row',alignItems:'center',gap:8,backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder},myRow:{borderColor:c.primary,backgroundColor:c.surfaceElevated},place:{width:30,height:30,borderRadius:10,alignItems:'center',justifyContent:'center',backgroundColor:c.surfaceElevated},placeText:{color:c.textMuted,fontSize: 12,fontWeight:'900'},rowEffect:{width:54,height:54,alignItems:'center',justifyContent:'center'},avatar:{width:43,height:43,borderRadius:22,borderWidth:2,borderColor:c.glassBorder,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(88,101,242,0.18)',overflow:'visible'},rowAvatarImage:{width:'100%',height:'100%',borderRadius:20},avatarDecorationBadge:{position:'absolute',right:-4,bottom:-3,width:19,height:19,borderRadius:10,alignItems:'center',justifyContent:'center',backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder,zIndex:2},myAvatar:{backgroundColor:'rgba(139,92,246,0.30)'},avatarText:{color:c.primaryLight,fontSize:17,fontWeight:'900'},identity:{flex:1,minWidth:0},nameLine:{flexDirection:'row',alignItems:'center',gap:6},name:{color:c.text,fontSize:13,fontWeight:'900',flexShrink:1},myName:{color:c.primaryLight},you:{backgroundColor:c.primary,borderRadius:5,paddingHorizontal:5,paddingVertical:2},youText:{color:'#FFFFFF',fontSize: 12,fontWeight:'900'},meta:{color:c.textMuted,fontSize: 12,marginTop:0},metaLine:{flexDirection:'row',alignItems:'center',gap:7,marginTop:5},points:{alignItems:'flex-end',minWidth:54},pointsValue:{color:c.text,fontSize:15,fontWeight:'900'},pointsLabel:{color:c.textMuted,fontSize: 12,fontWeight:'800',marginTop:2},
  state:{width:'100%',minHeight:150,borderRadius:23,padding:20,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:c.surface,borderWidth:1,borderColor:c.glassBorder},stateText:{color:c.textMuted,fontSize:12,lineHeight:18,textAlign:'center'},footer:{flexDirection:'row',alignItems:'flex-start',gap:8,marginTop:18,paddingHorizontal:2},footerText:{color:c.textMuted,fontSize: 12,lineHeight:15,flex:1},
 });
}
