// 剧本工坊 · 一条的字段分几组：头一组是立得住这一条的几样（名、归属、处境、一段说明），越往后越细；组名之外的归「其余」，
// 编号与程序自记的折在末尾。只管排布，不增不减字段。
const group = (id, title, words) => Object.freeze({ id, title, fields: Object.freeze(words.trim().split(/\s+/)) });

export const FIELD_GROUPS = Object.freeze({
  characters: Object.freeze([
    group('self', '其人', `name zi haoName displayName gender age alive dead isPlayer portrait faction party partyRank officialTitle title rankLevel role
      location regionId mapRegionId bio description background appearance`),
    group('ability', '才具与操守', `intelligence learning management administration military valor charisma diplomacy integrity benevolence loyalty ambition
      health stress morale honesty righteousness propriety benevolenceTrait wisdom traits skills wuchangOverride valueSystem`),
    group('persona', '性情与言行', `personality stance persona aiPersonaText behaviorMode innerThought personalGoal personalGoals coreMotivations redLines personalGrudges
      stressSources speechStyle diction dialogues secret hobbies`),
    group('kin', '家世与交游', `family familyRole familyStatus familyTier clanPrestige isRoyal royalRelation father mother spouse spouseRank familyMembers lineage
      mentor mentees superior relations rels playerRelation`),
    group('career', '履历与身家', `career occupation class socialClass courtRole rosterRole concurrentTitle concurrentTitles officialTitles honoraryTitles isEunuch eunuchOffice
      partyInfluence vassalType resources economyConfig works treasuryBinding`),
    group('origin', '出身与史源', `birthYear birthTime birthplace ethnicity culture faith isHistorical isFictional type active presenceState aliases formerNames
      historicalSources historicalSourceRef fictionalSources source isShaosongHeightened shaosongNote`),
    group('engine', '推演怎么用', 'importance aiTurnUse simulationHints aiStrategy aggression abilityAudit')
  ]),
  factions: Object.freeze([
    group('self', '其国', `name type factionType side leader leaderTitle factionLeaderTitle coLeader isPlayer playable color capital capitalName capitalId attitude playerRelation
      territory ideology mainstream culture desc description stateDescription`),
    group('power', '国力', `strength militaryStrength economy courtInfluence popularInfluence prestige cultureLevel population treasury innerTreasury cohesion currentMorale
      mainResources resources militaryBreakdown economicStructure techLevel economicPolicy economyDescription economyProfile fiscalCondition fiscalProfile publicOpinion warState`),
    group('plan', '方略', `goal goals currentAgenda strategy longTermStrategy strategicPriorities aiStrategy personality posture aggression primaryTarget primaryThreat
      strengths weaknesses openingProblems openingDilemmas tabooMoves decisionHints npcDecisionHints
      aiProfile aiPersonality aiAggressionProfile aiDecisionWeights aiBehaviorHints aiConditionalBehaviors aiImmersionHooks`),
    group('foreign', '邦交', 'allies enemies neutrals naturalAllies relations attitudeDetail diplomacyMatrix loyaltyToSong offendThresholds knownSpies'),
    group('people', '首领、储嗣与内部', 'leaderInfo leadership heirInfo succession members internalParties partyRelations internalTension politicalRules traits'),
    group('land', '疆土、官制与军制', 'territories territorySummary activityAreas isUnifiedPolity officeTree fiscalConfig militarySystem'),
    group('story', '始末', 'foundYear peakYear history historicalEvents timeline victoryConditions defeatConditions sourceRefs')
  ]),
  parties: Object.freeze([
    group('self', '其党', 'name faction leader status ideology crossFaction base org desc description'),
    group('power', '声势', 'influence cohesion satisfaction memberCount influenceDesc socialBase'),
    group('plan', '所图', 'currentAgenda shortGoal longGoal policyStance strategy strengths weaknesses focal_disputes agenda_history'),
    group('people', '党人与敌友', 'members memberNames leadership officePositions allies enemies neutrals rivalParty offendThresholds'),
    group('story', '始末', 'foundYear peakYear declineYear suppressedPeriod splinterFrom mergedWith history')
  ]),
  classes: Object.freeze([
    group('self', '其类', 'name faction status economicRole size mobility leader description'),
    group('state', '处境与所求', 'satisfaction influence unrestThreshold populationEstimate populationShare populationShareBasis privileges obligations demands'),
    group('people', '人与声气', 'representativeNpcs leaders supportingParties internalFaction'),
    group('more', '各地、动荡与生计', 'regionalVariants unrestLevels revoltState economicIndicators offendThresholds populationKeys populationView')
  ]),
  events: Object.freeze([
    group('self', '何事', 'name type category importance historical isOpeningEvent triggered description historicalNote'),
    group('when', '何时发', 'triggerTurn trigger chainNext'),
    group('who', '牵涉谁', 'affectedRegion linkedChars actors linkedFactions'),
    group('play', '演出与后果', 'narrative choices effect longTermConsequences aiHint')
  ]),
  initialTroops: Object.freeze([
    group('self', '其军', `name armyType type faction commander commanderTitle garrison garrisonName garrisonRegionName garrisonRegionId location locationName regionHint regionId mapRegionId
      state dispersed ethnicity activity description`),
    group('power', '兵力与士气', 'soldiers payrollStrength quality morale training loyalty control controlLevel mutinyRisk equipmentCondition composition equipment'),
    group('pay', '粮饷', `monthlyMoneyPayPerSoldier monthlyGrainPayPerSoldier monthlyClothPayPerSoldier payArrearsMonths payingFactionId salary monthlyUpkeep funding`),
    group('chain', '隶属与节制', 'militarySystemId ownerFactionId loyaltyAttribution commandAuthority commandChain sourceName')
  ]),
  positions: Object.freeze([
    group('self', '何职', 'name rank rankLevel authority succession bindingHint authoritySource authorityScope partyStandingWeight powerMinisterEligible desc duties description powers'),
    group('who', '谁在任', 'holder additionalHolders establishedCount headCount vacancyCount unrecordedCount vacantByRule occupancyStatus occupancyNote'),
    group('pay', '俸给', 'salary salaryKind salaryUnit salaryHeadcount salaryPriority fiscalFunding regionId perPersonSalary monthlyPay privateIncome'),
    group('fund', '公库', 'publicTreasuryInit treasuryBinding'),
    group('own', '归属', 'faction ownerFactionId')
  ]),
  adminDivision: Object.freeze([
    group('self', '其地', `name level type divisionType regionType historicalTitle officialPosition governor governorOffice commander factionName factionId dejureOwner capital capitalChildId parent province
      circuitName terrain description strategicValue specialCulture prefectures`),
    group('mood', '民情', `minxin minxinLocal corruption corruptionLocal prosperity unrest publicOrder taxPressure taxLevel autonomy securityContext socialConditions
      threats recentDisasters disaster`),
    group('people', '户口', `population populationDetail byGender byAge byEthnicity byFaith bySettlement baojia carryingCapacity demographicAccounting renliSeed`),
    group('money', '钱粮与物产', `economy tax grain military resources specialResources economyBase tags fiscalDetail fiscal publicTreasuryInit treasuryBinding tradeRoutes mapAccounting`),
    group('culture', '人文与治理', 'academies leadingGentry religiousSites governanceNote governanceDetail governanceMilitary custodyNote'),
    group('map', '在舆图上', 'mapRegionId regionId mappedRegions sourceRefs')
  ])
});

// 编号与注记：别处凭编号认它，或是程序、修史的人自记的（下划线起头）——一般不用动手，归一组折起
const META = new Set(['id', 'sid', 'stableId', 'uid', 'mapLocationBinding', 'refinementVersion', 'cardParityVersion', 'historicalSourceKey', 'wuchangAssessment',
  'schemaVersion', 'isSupplement', 'dataConfidence', 'sourceTag', 'groupKey', 'parentId', 'parentDivisionId', 'originalMapRegionId']);
export function isMetaKey(key) {
  return META.has(key) || /^_/.test(String(key));
}
// 名旁边跟着的那份编号（faction 与 factionId、memberNames 与 memberIds）：选名字时一并写好，不必单看，也归末一组。
// 没有名与它作伴的（interceptRegionIds……）照常摆着
export function isPairedId(key, item) {
  const m = /^(.+?)Id(s?)$/.exec(String(key));
  if (!m || !item) return false;
  return (m[2] ? [m[1] + 's', m[1] + 'Names', m[1]] : [m[1]]).some((k) => Object.hasOwn(item, k));
}
export const META_TITLE = '编号与注记';

// 按分组排一个条目的键：组内按定义次序（条目里有的），组外剩下的归「其余」；编号与注记归末一组（fold：折起）
export function groupFields(topKey, item) {
  const groups = Object.hasOwn(FIELD_GROUPS, topKey) ? FIELD_GROUPS[topKey] : null;
  const all = Object.keys(item || {});
  const isMeta = (k) => isMetaKey(k) || isPairedId(k, item);
  const rank = (k) => (k.startsWith('_') ? 2 : k === 'id' ? 0 : 1);   // 编号在前，程序自记的在后
  const meta = all.filter(isMeta).sort((a, b) => rank(a) - rank(b));
  const keys = all.filter((k) => !isMeta(k));
  const tail = meta.length ? [{ id: 'meta', title: META_TITLE, fields: meta, fold: true }] : [];
  if (!groups) return (keys.length ? [{ id: 'all', title: '', fields: keys }] : []).concat(tail);
  const used = new Set();
  const out = [];
  for (const g of groups) {
    const fields = g.fields.filter((f) => keys.includes(f) && !used.has(f));
    fields.forEach((f) => used.add(f));
    if (fields.length) out.push({ id: g.id, title: g.title, fields });
  }
  const rest = keys.filter((k) => !used.has(k));
  if (rest.length) out.push({ id: 'rest', title: '其余', fields: rest });
  return out.concat(tail);
}
