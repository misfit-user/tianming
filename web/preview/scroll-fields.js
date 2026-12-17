// 著卷：字段表只负责把控件指向原卷中的叶子，不投影、不展平、不制造派生剧本。
(function(window) {
  "use strict";
  const locale=window.TM.ScrollLocale;
  const dict = [
    ["剧本总览", "总览", "book", null, "剧本名"],
    ["人物", "人物簿", "man", "characters", "姓名"],
    ["势力", "势力谱", "flag", "factions", "势力名"],
    ["朝廷制度", "官署录", "court", "officeTree", "官署名"],
    ["行政区划", "城邑志", "map", "cities", "城邑名"],
    ["经济人口", "度支簿", "grain", null, ""],
    ["军务", "军籍", "shield", "military.initialTroops", "军队名"],
    ["事件", "纪事", "cal", "events", "事件名"],
    ["推演规则", "推演则例", "yin", null, ""]
  ];
  const groupIds = ["scenarioOpening", "peopleLineages", "factionsSociety", "courtInstitutions", "adminMap", "economyPopulation", "militaryFrontier", "eventsChronicle", "rulesAi"];
  const faces = { "袁崇焕": 0, "朱由检": 1, "魏忠贤": 2, "周皇后": 3, "孙承宗": 4, "崔呈秀": 5 };
  const roots = new Set("name dynasty era role emperor playerInfo overview gameSettings startYear startMonth background opening openingText characters relations families items factions parties classes factionRelations officeTree government cities adminHierarchy guoku populationConfig economyConfig military events rigidHistoryEvents timeline globalRules rules variables imperialEdicts influenceGroups offendGroups".split(" "));
  const safePart = (k) => !!k && !/[.\[\]\x00-\x1f]/.test(k) && !["__proto__", "prototype", "constructor", "toJSON"].includes(k);
  const at = (obj, path) => !path ? obj : path.split(".").reduce((o, k) => o && typeof o === "object" && Object.hasOwn(o, k) ? o[k] : void 0, obj);
  // 统一全卷检索、名单和选单的中文/全角输入口径；只折叠显示文字，不改原卷值。
  const searchText = (...items) => items.flat().filter(v=>typeof v==="string" || typeof v==="number")
    .join(" ").normalize("NFKC").toLowerCase();
  const searchTokens = input => searchText(input).trim().split(/\s+/).filter(Boolean);
  const key = (o, ...args) => args.find((k) => o && Object.hasOwn(o, k)) || args[0];
  function buckets(sc, m) {
    const list = dict[m][3];
    const optional = (path, label) => Array.isArray(sc[path]) ? [[path, label]] : [];
    if (m === 1) return [[list, "人物"], ...optional("relations", "人物关系"), ...optional("families", "家族"), ...optional("items","物品")];
    if (m === 2) return [[list, "势力"], ...optional("parties", "党派"), ...optional("classes", "阶层"),
      ...optional("factionRelations", "势力关系")];
    if (m === 7) {
      const labels = {historical:"历史", random:"随机", upcoming:"待发", conditional:"条件"};
      const events = sc.events && typeof sc.events === "object" && !Array.isArray(sc.events) ?
        Object.keys(sc.events).filter(k => safePart(k) && Array.isArray(sc.events[k]))
          .map((k,i) => ["events." + k, Object.hasOwn(labels,k) ? labels[k] : locale.bucket(k,i)]) : [[list,"事件"]];
      if (sc.rigidHistoryEvents?.length) events.push(...optional("rigidHistoryEvents", "历史节点"));
      if (Array.isArray(sc.timeline) && sc.timeline.length) events.push(["timeline","编年"]);
      else if (sc.timeline && typeof sc.timeline === "object" && !Array.isArray(sc.timeline)) {
        const eras = {past:"往事",present:"当下",future:"将来"};
        for (const [i,key] of Object.keys(sc.timeline).filter(safePart).entries())
          if (Array.isArray(sc.timeline[key]) && sc.timeline[key].some(v=>v && typeof v==="object"))
            events.push(["timeline."+key,"编年 · "+(Object.hasOwn(eras,key) ? eras[key] : locale.bucket(key,i))]);
      }
      return events;
    }
    if (m !== 4) return [[list, dict[m][1]]];
    let items = [[list, "城邑"]];
    let a = sc.adminHierarchy;
    if (Array.isArray(a)) items.push(["adminHierarchy", "辖区"]);
    else for (let k of Object.keys(a || {})) {
      if (safePart(k) && Array.isArray(a[k]?.divisions))
        items.push(["adminHierarchy." + k + ".divisions", a[k].factionName || a[k].name || (k === "player" ? "本朝辖区" : locale.bucket(k,items.length-1)+"辖区")]);
    }
    return items;
  }
  const systemNames = {
    items:"物品", military:"军务", techTree:"科技树", civicTree:"民政树", events:"事件", map:"地图",
    characters:"人物", factions:"势力", classes:"阶层", rules:"规则", officeTree:"官制", parties:"党派",
    variables:"变量", timeline:"时间线", economy:"经济", diplomacy:"外交", tinyi:"廷议", keju:"科举"
  };
  const present = (obj,k) => !!obj && Object.hasOwn(obj,k);
  const integer = p => /(?:^|\.)(?:startYear|startMonth|startDay|daysPerTurn|turnDuration|eraStartYear|establishedCount|vacancyCount|payArrearsMonths|triggerTurn|startTurn|endTurn|turn|age|birthYear|deceasedYear|year|month|day|memberCount|soldiers|population|nationalHouseholds|nationalMouths|nationalDing|hiddenPopulation)$/.test(p);
  function options(p, raw) {
    const known = {
      "gameSettings.turnUnit": ["日","周","月","季","年"],
      "gameSettings.gameMode": [["yanyi","演义"],["strict_hist","史实"]]
    };
    let values = known[p];
    if (/^adminHierarchy\..*\.regionType$/.test(p)) {
      // 正式剧本既有内部代码，也有按朝代自定的层级名称。对后者不改控件、
      // 不代换旧值；官方登记则显示中文，保存时继续使用原有代码。
      const region = {
        normal:"常设辖区",jimi:"羁縻",tusi:"土司",fanbang:"藩属",imperial_clan:"宗藩王封",
        frontier_defense:"边防辖区",disaster_zone:"灾区",banner_core:"八旗核心区",banner_homeland:"八旗本土",
        occupied_frontier:"边地占领区",nomadic_confederation:"游牧联盟",maritime:"海上辖区",leased_port:"租借港口",
        company_colony:"商社殖民地",colonial_governorate:"殖民总督辖区",foreign_khanate:"域外汗国",
        oasis_beglik:"绿洲伯克领",nomadic_khanate:"游牧汗国",tribal_frontier:"边地部族",
        frontier_trade_zone:"边贸辖区",foreign_shogunate:"幕府辖区",foreign_kingdom_split:"域外分治王国"
      };
      if(!raw||Object.hasOwn(region,raw)) values=Object.entries(region);
    }
    const person=/^characters\.\d+\.(type|familyTier|royalRelation|spouseRank)$/.exec(p);
    if (person) {
      const rows=window.TM_SCENARIO_EDITOR_RESET_APP?.characterOptions?.(person[1]);
      // common 与 commoner 在原词典里都作“平民”；只有重名选项才额外标注原键。
      if (rows?.length) values=rows.map(([id,label])=>[id,locale.enumLabel(p,id)||label]);
    }
    if (/^officeTree\.\d+(?:\.subs\.\d+)*\.positions\.\d+\.authority$/.test(p))
      values=[["decision","决策权"],["execution","执行权"],["supervision","监察权"],["advisory","咨询权"],["ceremonial","礼仪权"]];
    if (/^officeTree\.\d+(?:\.subs\.\d+)*\.positions\.\d+\.succession$/.test(p))
      values=[["appointment","朝廷任命"],["examination","科举选授"],["recommendation","廷推会推"],["military","军功授职"],["hereditary","世袭袭替"]];
    if (/^military\.initialTroops\.\d+\.loyaltyAttribution$/.test(p))
      values = [["leader","领袖"],["commander","统帅"],["local","地方"],["throne","君主"],["banner","旗属"],["state","国家"]];
    if (p === "gameSettings.turnUnit" && ["day","week","month","season","year"].includes(raw))
      values = [["day","日"],["week","周"],["month","月"],["season","季"],["year","年"]];
    if (/^characters\.\d+\.gender$/.test(p)) values = ["male","female"].includes(raw)
      ? [["male","男"],["female","女"]] : ["男","女"];
    if (!values || !(raw == null || typeof raw === "string")) return null;
    const pairs = values.map(x => Array.isArray(x) ? x : [x,x]);
    if (raw && !pairs.some(([k])=>k===raw)) pairs.push([raw,raw+"（原值）"]);
    return [["","未填写"],...pairs];
  }
  function suggestions(sc, p) {
    let rows, key = p.split(".").pop(), initial = [];
    if (/^military\.initialTroops\.\d+\.(armyType|quality|equipmentCondition)$/.test(p)) {
      rows = sc.military?.initialTroops;
      if (key === "armyType") initial = ["禁军","边军","藩镇军","地方守备","水师","乡勇/民兵","自定义"];
    } else if (/^events(?:\.[^.]+)?\.\d+\.(type|category|importance)$/.test(p)) {
      rows = Array.isArray(sc.events) ? sc.events : Object.values(sc.events || {}).flatMap(x=>Array.isArray(x)?x:[]);
      if (key === "importance") initial = ["关键","重要","普通"];
      if (key === "type") initial = ["historical","conditional","random","story","chain"];
    } else if (/^(relations|factionRelations)\.\d+\.type$/.test(p)) rows = sc[p.split(".")[0]];
    else if (/^items\.\d+\.(type|kind|category|rarity|quality|grade)$/.test(p)) rows = sc.items;
    else if (/^characters\.\d+\.familyMembers\.\d+\.relation$/.test(p))
      rows = (Array.isArray(sc.characters) ? sc.characters : []).flatMap(c=>Array.isArray(c?.familyMembers) ? c.familyMembers : []);
    else if (/^characters\.\d+\.(ethnicity|culture|faith|familyTier|familyRole|occupation|partyRank)$/.test(p)) rows = sc.characters;
    else if (/^timeline(?:\.[^.]+)?\.\d+\.status$/.test(p)) rows = at(sc,p.split(".").slice(0,-2).join("."));
    else if (/^(cities|factions)\.\d+\.type$/.test(p)) rows = sc[p.split(".")[0]];
    else if (p.startsWith("officeTree.") && key === "rank") rows = (Array.isArray(sc.officeTree) ? sc.officeTree : []).flatMap(t => Array.isArray(t?.positions)?t.positions:[]);
    else return [];
    return [...new Set(initial.concat((Array.isArray(rows)?rows:[]).map(o=>o?.[key])
      .filter(x=>typeof x==="string" && x.length && x.length<=40)))].slice(0,80);
  }
  // 旧卷可能把“约三万”“不详”等原文写在数值位。number 控件会把它显示成空白。
  function rawNumber(raw, type) {
    return Array.isArray(type) && typeof raw==="string" && raw!=="" &&
      (!/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(Number(raw)));
  }
  function rangeText(type) {
    if (!Array.isArray(type)) return "";
    if (type[0]===-Number.MAX_VALUE && type[1]!==Number.MAX_VALUE) return "至多为 "+type[1];
    if (type[0]!==-Number.MAX_VALUE && type[1]===Number.MAX_VALUE) return "至少为 "+type[0];
    if (type[1]>=1e12 && type[0]>=0) return type[0]===0 ? "不能小于零" : "至少为 "+type[0];
    if (type[0]<=-1e12 && type[1]>=1e12) return "";
    return type[0]+" 至 "+type[1];
  }
  function checkedValue(raw, input, type, path = "") {
    if (type === "power") {
      if ((raw===undefined || typeof raw==="boolean") && (input==="true" || input==="false")) return input==="true";
      throw Error("请选择是否授予该项职权。");
    }
    if (type === "bool" && typeof raw === "boolean" && typeof input === "boolean") return input;
    if (Array.isArray(type) || typeof raw === "number") {
      const n = Number(input);
      if (!input.trim() || !Number.isFinite(n) || Array.isArray(type) && (n < type[0] || n > type[1])) throw Error("请填写有效数值" + (Array.isArray(type) ? "（" + rangeText(type) + "）" : ""));
      if (integer(path) && !Number.isSafeInteger(n)) throw Error("请填写整数");
      return typeof raw === "string" ? input : n;
    }
    if (raw !== void 0 && typeof raw !== "string") throw Error("复合字段请用专业编辑。");
    return input;
  }
  // 晚唐、天启使用 min/max/value；绍宋的分类变量使用 range/initial。没有区间的数量不硬套百分制。
  function boundsOf(v) {
    if (!v || typeof v!=="object" || Array.isArray(v)) return;
    const main=present(v,"initial")?"initial":present(v,"value")?"value":null;
    if (!main || !Number.isFinite(v[main])) return;
    const pair=Number.isFinite(v.min)&&Number.isFinite(v.max);
    const ranged=Array.isArray(v.range)&&v.range.length===2&&v.range.every(Number.isFinite);
    if (pair && ranged) {
      if (v.min!==v.range[0]||v.max!==v.range[1]) return;
      return {main,min:v.min,max:v.max};
    }
    if (pair) return {main,min:v.min,max:v.max,keys:["min","max"]};
    if (ranged) {
      if (Number.isFinite(v.min) || Number.isFinite(v.max)) return;
      return {main,min:v.range[0],max:v.range[1],keys:["range.0","range.1"]};
    }
    if (Number.isFinite(v.min)) return {main,min:v.min,max:Number.MAX_VALUE,single:true};
    if (Number.isFinite(v.max)) return {main,min:-Number.MAX_VALUE,max:v.max,single:true};
  }
  function groups(sc, m, k, section) {
    const val = (p) => at(sc, p), isArray = (p) => Array.isArray(val(p)), group = () => dict[m], entry = () => val(k) || {};
    const x = entry(), d = (n2, l, type = "s", width = 1) => [k && !n2.startsWith("@") ? k + "." + n2 : n2.replace(/^@/, ""), l, type, width], field = (n2, l, w = 1) => d(n2, l, "s", w), text = (n2, l) => d(n2, l, "a", 3), num = (n2, l, min = 0, max = 100) => d(n2, l, [min, max]), large = (n2, l) => num(n2, l, 0, 1e13), n = field("name", group()[4], m === 1 ? 1 : 3), g = (x2, y, a = "") => [x2, y, a], title = field("title", "称谓", 2), loc = field("location", "所在地"), fac = field("faction", "所属势力"), arr = (p) => Array.isArray(val(p)) ? val(p) : [], money = ["钱", "粮", "布"];
    const extra = (obj, name, spec) => present(obj, name) ? [spec] : [];
    const flag = (p, label) => typeof val(d(p,label)[0]) === "boolean" ? [d(p,label,"bool")] : [];
    const gs = sc.gameSettings || {}, enabled = gs.enabledSystems || {};
    const player=sc.playerInfo;
    const legacy=m===0 && !present(sc,"nativeStart") && !!player && typeof player==="object" && !Array.isArray(player);
    const has = (p,label,width=1) => extra(x,p,field(p,label,width));
    const bounded = (p,label,min=0,max=100) => extra(x,p,num(p,label,min,max));
    const list = (p,label) => Array.isArray(x[p]) ? [field(p,label,3)] : [];
    const econ = sc.economyConfig || {};
    const qualified = /^[^.]+/.exec(k || "")?.[0];
    const bind = key => extra(x,key,field(key, {officeId:"任职官位", departmentId:"所属官署", regionId:"所属地块",
      ownerFactionId:"建制归属", payingFactionId:"出饷势力", characterId:"人物", factionId:"势力", targetCharacterId:"目标人物",
      targetFactionId:"目标势力", targetArmyId:"目标军队", armyId:"关联军队", cityId:"关联城邑", nextEventId:"后续事件"}[key] || key,2));
    function positionRows(path = "", department = x, title = "", controls=false) {
      const list = Array.isArray(department?.positions) ? department.positions : [];
      const rows = list.flatMap((pos, i) => {
        if (!pos || typeof pos !== "object") return [];
        const sub = path + "positions." + i + ".";
        if (controls) {
          const size=num(sub+"establishedCount","编制人数",0,Number.MAX_SAFE_INTEGER);
          size.push((title?title+" · ":"")+(typeof pos.name==="string" && pos.name || "第 "+(i+1)+" 职"));
          const powers=[["appointment","任免"],["impeach","弹劾"],["supervise","监察"],
            ["taxCollect","征税"],["militaryCommand","统军"]];
          const rights=powers.flatMap(([k,label],index)=>{
            if (index>=3 && !present(pos.powers,k)) return [];
            return [d(sub+"powers."+k,label+"权","power")];
          });
          return [size,num(sub+"vacancyCount","空缺人数",0,Number.MAX_SAFE_INTEGER),large(sub+"salary","月俸"),
            field(sub+"authority","职权类别"),field(sub+"succession","授职方式",2),
            ...rights,field(sub+"perPersonSalary","俸禄记述",3)];
        }
        const head = field(sub+"name","官名");
        head.push((title ? title+" · " : "")+"第 "+(i+1)+" 职");
        return [head, field(sub+"rank","品秩"), field(sub+"holder","任职者"),
          ...extra(pos,"additionalHolders",field(sub+"additionalHolders","其他任职者",3)),
          ...present(pos,"faction")||present(pos,"factionId") ? [field(sub+"faction","所属势力")] :
            extra(pos,"ownerFactionId",field(sub+"ownerFactionId","建制归属")),
          ...extra(pos,"regionId",field(sub+"regionId","任职地块",2)),
          text(sub+key(pos,"duties","desc","description"),"职责")];
      });
      const children = Array.isArray(department?.subs) ? department.subs : [];
      return rows.concat(children.flatMap((node,i)=>positionRows(path+"subs."+i+".", node,
        [title,typeof node?.name==="string" ? node.name : "下属官署 "+(i+1)].filter(Boolean).join(" / "),controls)));
    }
    function departmentRows(path,trail) {
      return arr(k+"."+path+"subs").flatMap((node,i)=>{
        if (!node || typeof node!=="object" || Array.isArray(node)) return [];
        const p=path+"subs."+i+".", head=[...trail,node.name || "下属官署 "+(i+1)];
        const dkey=["desc","description"].find(key=>typeof node[key]==="string");
        return [[...field(p+"name","下属官署名",3),head.join(" / ")],
          ...present(node,"faction") || present(node,"factionId") ? [field(p+"faction","所属势力",3)] : [],
          ...dkey ? [text(p+dkey,"职掌")] : [],...departmentRows(p,head)];
      });
    }
    const named = (row, name, label, path = "", width = 2) =>
      present(row,name) || present(row,name+"Id") ? [field(path+name,label,width)] : [];
    const heading = (spec,name) => [...spec,name];
    const kinship = () => {
      const rows = ["father","mother","spouse"].flatMap((name,i)=>
        typeof x[name]==="string" || present(x,name+"Id") ? named(x,name,["父亲","母亲","配偶"][i]) : []);
      for (const [i,member] of arr(k+".familyMembers").entries()) {
        const path="familyMembers."+i+".";
        if (!member || typeof member!=="object") continue;
        const kin = typeof member.name==="string" || present(member,"characterId")
          ? [field(path+"name","亲属姓名",2)] : [];
        const data = [...kin,...extra(member,"relation",field(path+"relation","关系")),
          ...extra(member,"zi",field(path+"zi","表字")),...extra(member,"title",field(path+"title","称谓",2)),
          ...extra(member,"generation",field(path+"generation","辈次")),
          ...extra(member,"age",num(path+"age","年龄",0,150)),
          ...extra(member,"deceasedYear",num(path+"deceasedYear","卒年",-9999,9999)),
          ...flag(path+"dead","已故"),...flag(path+"inLaw","姻亲"),...extra(member,"note",text(path+"note","亲属记述"))];
        if (data.length) rows.push(heading(data[0],"亲属 "+(i+1)+(present(member,"characterId") ? " · 人物关联" : " · 原卷记述")),...data.slice(1));
      }
      return rows.length ? [g("亲属",rows,"有编号的亲属从人物簿选择，其余可取名或照录史料。更换姓名不代填生平，也不新建反向关系。")] : [];
    };
    const sources = () => {
      const entries = arr(k+".historicalSources").flatMap((source,i)=>
        typeof source==="string" ? [text("historicalSources."+i,"史料 "+(i+1))] : []);
      return entries.length ? [g("史料",entries,"逐条校对原文，不合并引文或改写人物小传。复合史料请用专业编辑。")] : [];
    };
    function children(path,parent,title) {
      const rows = Array.isArray(parent?.children) ? parent.children : [];
      return rows.flatMap((item,i)=>{
        if (!item || typeof item!=="object") return [];
        const prefix = path+"children."+i+".";
        const label=[title,item.capital===true ? "治所":"",item.id,item.mapRegionId && "地块 "+item.mapRegionId].filter(s=>s!==undefined && s!==null && s!=="").join(" · ");
        return [heading(field(prefix+"name","地名",2),label || "下辖地区 "+(i+1)),
          field(prefix+key(item,"regionType","divisionType","type"), "类别"),
          ...named(item,"governor","地方长官",prefix),
          ...extra(item,"officialPosition",field(prefix+"officialPosition","长官职衔",2)),
          ...extra(item,"governorOffice",field(prefix+"governorOffice","主官官位",2)),
          ...named(item,"commander","驻防统帅",prefix),
          ...extra(item,"capitalChildId",field(prefix+"capitalChildId","治所（仅下辖地区）",2)),
          ...children(prefix,item,[title,item.name].filter(Boolean).join(" / "))];
      });
    }
    // 关系是有方向的，两端没有“姓名”一格，也不能用排序后的位置替代原值。
    if (qualified === "relations" || qualified === "factionRelations") {
      const family = qualified === "relations";
      return [g(family ? "人物关系" : "势力关系",[field("from","关系起点",3),field("to","关系对象",3),
        field("type","关系性质"),num("value","关系值",-100,100),...bounded("reverseValue","反向关系",-100,100),
        ...bounded("affinity","亲近",-100),...bounded("trust","信任",-100),...bounded("respect","敬重",-100),
        ...bounded("fear","畏惧"), text(key(x,"desc","description"),"缘由")],
        "只改本条。顺序有意义，不会替另一方新建反向关系。")];
    }
    if (qualified === "families") return [
      g("家族概况",[field("name","家族名",3),field("tier","家格"),num("prestige","声望"),
        field("ancestralSeat","祖籍"),field("currentHead","家主",2),...has("heir","继承人"),
        ...has("founder","始祖",3),...list("members","成员"),
        text(key(x,"desc","description","tradition"),"家族记述")],
      "家主、始祖等可能留有史料批注，可取用人物姓名；改动名单不会替人物改家世。")];
    if (qualified === "items") {
      const owner=key(x,"owner","holder","currentOwner","ownerName","keeper");
      return [g("物品簿",[field("name","物品名",3),field(key(x,"type","kind","category","group"),"种类"),
        field(key(x,"rarity","quality","grade"),"品级"),...has("era","年代"),
        field(owner,"持有人或保管处",3), large(key(x,"quantity","count","amount"),"数量"),
        large(key(x,"value","price","worth"),"价值"), text(key(x,"desc","description","note"),"记述"),
        ...extra(x,"provenance",text("provenance","来历")),text("effect","效果")],
        "保管处既可填官署或地点，也可从人物簿取名。未登记的原值不会自动改写。")];
    }
    if (qualified === "timeline") return [g("编年记事",[
      ...bounded("year","年",-9999,9999),...bounded("month","月",1,12),...bounded("day","日",1,31),
      ...has("date","纪年原文",2),...bounded("turn","相对回合",-1e9,1e9),...has("category","分类"),
      ...flag("isHistorical","史实"),...has("status","时段"),...has("title","题名",3),...has("name","名称",3),
      ...extra(x,"note",text("note","附记")),
      ...extra(x,"event",text("event","纪事原文")),...extra(x,"description",text("description","详述")),
      ...list("linkedChars","相关人物"),...list("linkedFactions","相关势力")],
      present(x,"turn") ? "开局以前的相对回合可以是负数。纪年照录原文，不会自动改动日期或触发事件。" :
      "题名与纪事原文分别保留。编年中的叙述不作为事件编号，也不会触发推演。")];
    if (qualified === "classes") return [g("阶层概况",[field("name","阶层名",3),...has("faction","所属势力",2),
      ...named(x,"leader","代表"),...has("status","地位"),...bounded("satisfaction","满意度"),...bounded("influence","影响力"),
      ...bounded("unrestThreshold","动荡阈值"),...list("leaders","代表人物"),
      ...list("representativeNpcs","相关人物"),...list("supportingParties","支持党派"),
      text(key(x,"description","desc"),"阶层记述")])];
    if (qualified === "rigidHistoryEvents") return [g("历史节点",[n,...bounded("triggerTurn","触发回合",0,1e9),
      ...flag("historical","史实事件"),text("trigger","触发条件"),text("narrative","叙事")],
      "这里只修改节点的文字与时机。分支选择和后果保留原结构。")];
    switch (m) {
      case 0:
        return [g("身份与时代", [n, field("dynasty", "朝代"),
          field("era", "时代", 2),
          field("role", "玩家身份", 2),
          field("emperor", "统治者"),
          text("overview", "剧本概述")]),
          g("时间与设置", [num("gameSettings.startYear", "开局年份", -9999, 9999),
          num("gameSettings.startMonth", "开局月份", 1, 12),
          num("gameSettings.startDay", "开局日期", 1, 31),
          field("gameSettings.eraName", "年号"),
          num("gameSettings.daysPerTurn", "每回合天数", 1, Number.MAX_SAFE_INTEGER),
          ...extra(gs,"turnDuration",num("gameSettings.turnDuration","回合跨度",1,10000)),
          ...extra(gs,"turnUnit",field("gameSettings.turnUnit","跨度单位")),
          ...extra(gs,"eraStartYear",num("gameSettings.eraStartYear","年号起始年",-9999,9999)),
          ...extra(gs,"gameMode",field("gameSettings.gameMode","推演方式")),
          num("startYear", "顶层年份", -9999, 9999), ...val("startMonth") != null ? [num("startMonth", "顶层月份", 1, 12)] : []], "每回合天数优先于跨度。顶层纪年和历法分别保存；顶层年份为空时可直接沿用开局年。"),
          g("系统开关", [...flag("gameSettings.enableGanzhi","干支年"), ...flag("gameSettings.enableGanzhiDay","干支日"),
            ...flag("gameSettings.enableEraName","显示年号"), ...Object.keys(enabled).filter(safePart).flatMap((k2,i)=>
              flag("gameSettings.enabledSystems."+k2, present(systemNames,k2) ? systemNames[k2] : locale.system(k2,i)))], "只列出原卷已设置的开关。关闭不会删除该章资料。"),
          g("时代背景", [text("background", "时代背景")]),
          g("开场叙事", [text("opening", "开场白"), ...val("openingText") != null ? [text("openingText", "旧版开场")] : []]),
          ...(legacy && ["characterId","characterName","factionId","factionName"].some(k=>present(player,k)) ?
            [g("开局身份",[
              ...present(player,"characterName") || present(player,"characterId") ? [field("playerInfo.characterName","开局人物",3)] : [],
              ...present(player,"factionName") || present(player,"factionId") ? [field("playerInfo.factionName","开局势力",3)] : [],
              ...extra(player,"playerRole",field("playerInfo.playerRole","身份称谓",3)),
              ...extra(player,"factionGoal",text("playerInfo.factionGoal","势力目标"))
            ],"本卷为单主角。人物、势力和称谓分别核对。改选不自动授职、移交权力或重写人物归属。")] : [])];
      case 1:
        return [g("身份履历", [n, field("zi", "表字"),
          field("haoName", "别号"), d("gender", "性别", "gender"),
          num("age", "年龄", 0, 150),
          field("birthplace", "籍贯"), title, loc, text(key(x, "bio", "desc", "description"), "人物小传")]),
          g("官职家世", [field("officialTitle", "职衔（原文）", 2), fac, field("role", "身份"),
          ...has("concurrentTitle","兼任职衔",2), field("party", "党派"),
          field("family", "家族"), ...named(x,"mentor","师承"), ...has("superior","上司（原文）",3), ...bounded("birthYear","生年",-9999,9999),
          ...has("class","所属阶层"), ...list("studentsIds","门生"), ...list("mentees","受业者"),
          ...bind("officeId"), ...bind("departmentId"), ...flag("alive","在世"), ...flag("isHistorical","史实人物"),
          ...flag("isRoyal","宗室"), ...has("ethnicity","族属"),...has("culture","文化"),...has("faith","信仰"),
          ...has("familyTier","门第"),...has("familyRole","家中身份"),...has("partyRank","党内职分"),
          ...has("royalRelation","宗室关系"), ...has("spouseRank","配偶位分"), ...has("type","人物类别"),
          field("stance", "立场", 3)], "职衔是原文称谓。要调整实际任职者，请从档案上方打开已关联的官位，或到「典制官署」选任。"),
          g("才具、五常与心性", [
            // 顺序与正式新版列传一致。完整词便于填写；在案卷中不补运行时零值。
            ...[["八维才具", [["intelligence","智谋"],["valor","勇武"],["military","统军"],["administration","行政"],
              ["management","经营"],["diplomacy","外交"],["charisma","魅力"],["benevolence","仁厚"]]],
              ["五常心性", [["wuchang.ren","仁"],["wuchang.yi","义"],["wuchang.li","礼"],["wuchang.zhi","智"],["wuchang.xin","信"]]],
              ["其他心性", [["loyalty","忠诚"],["ambition","野心"],["integrity","操守"]]]]
              .flatMap(([heading, rows])=>rows.map(([key,label],i)=>i===0 ? [...num(key,label),heading] : num(key,label)))],
            "各项均为 0 至 100，可拖动也可填写。八维的仁厚与五常的仁分别记载；未填写不计作零。"),
          g("性情志向", [text("personality", "性情"),
          text("appearance", "相貌"),
          text("innerThought", "内心独白"),
          text("personalGoal", "个人志向"),
          text("aiPersonaText", "推演人设"),
          ...(Array.isArray(sc.traitDefinitions) && sc.traitDefinitions.length ? list("traitIds","特质（按卷内定义）") : [])],
          Array.isArray(x.traitIds) && sc.traitDefinitions?.length ?
            "特质按原编号保存。未列入本卷定义的旧特质仍保留，不会自动补配。" : ""), ...kinship(), ...sources()];
      case 2:
        if (qualified === "parties") return [g("党派概况",[field("name","党派名",3),field("leader","领袖"),fac,
          ...flag("crossFaction","跨势力"),...has("rivalParty","主要对手",2),...bounded("influence","影响力"),...bounded("cohesion","凝聚力"),
          ...bounded("satisfaction","满意度"),...has("ideology","主张",3),text(key(x,"desc","description"),"党派记述")]),
          g("名册与议程",[
            ...["deputy","spokesman","scholar","enforcer"].flatMap((k,i)=>extra(x.leadership,k,
              field("leadership."+k,["副手","代言人","学者","执事"][i],2))),
            ...Array.isArray(x.memberIds) ? [field("memberIds","党派成员",3)] :
            Array.isArray(x.members) ? [field("members","党派成员",3)] :
            typeof x.members==="string" ? [text("members","成员记述")] : [],
            ...(!Array.isArray(x.memberIds) && typeof x.members==="string" ?
              bounded("memberCount","在册人数",0,Number.MAX_SAFE_INTEGER) : []),
            ...list("officePositions","关联官职"),
            ...extra(x,"currentAgenda",text("currentAgenda","当前议程")),...extra(x,"shortGoal",text("shortGoal","近期目标"))],
            Array.isArray(x.memberIds) ? "按编号记名；仅在名册与人物档案一致时联动。跨党兼任和旧档冲突请用专业编辑。" :
            "保留原有记述与人物档案，不会自动重算党派人数。")];
        return [g("势力概况", [n, field("leader", "首领"), field(present(x,"capitalName") ? "capitalName" : "capital", "都城",2),
          ...extra(x,"coLeader",field("coLeader","共同首领")),
          ...extra(x,"leaderTitle",field("leaderTitle","首领称号",2)),
          field("type", "政体"), text(key(x, "stateDescription", "description", "desc"), "形势记述")]),
          g("势力数值", [num("strength", "综合实力", 0, 1e8),
          num("militaryStrength", "军力", 0, 1e8),
          num("economy", "经济", 0, 1e8),
          num("courtInfluence", "朝堂影响"),
          num("popularInfluence", "民间影响")]),
          ...(Array.isArray(x.members) || typeof x.members==="string" || x.leadership || Array.isArray(x.internalParties) ||
            Array.isArray(x.naturalAllies) || present(x,"targetFactionId") ? [g("主事与成员",[
            ...list("internalParties","内部党派"),...list("naturalAllies","天然盟友"),...bind("targetFactionId"),
            ...["regent","chancellor","general","spy"].flatMap((key,i) => extra(x.leadership,key,
              field("leadership."+key,["摄政","执政","主将","耳目"][i],3))),
            ...(typeof x.members==="string" ? [text("members","成员记述")] : list("members","成员"))],
            "主事者可保留职衔、多人并列与史料原文。成员名单不代替人物档案中的所属势力。")] : [])];
      case 3: {
        const depts=departmentRows("",[x.name].filter(Boolean));
        return [g("官署", [n, field("faction", "所属势力", 3), text(key(x, "desc", "description"), "职掌"),...depts]),
          g("属官", positionRows(), "此处登记实际任职。普通单席同步调整空缺；多人同职请另核人数，不会改写人物职衔。"),
          g("选官制度", [field("@government.name", "制度名", 3),
          text("@government.description", "制度说明"),
          text("@government.selectionSystem", "选官"),
          text("@government.promotionSystem", "升迁")], "这组字段适用于整个剧本。"),
          g("编制职权",positionRows("",x,"",true),"空缺人数不能超过编制。月俸沿用本卷单位；俸禄记述和实际金额分开保存。")];
      }
      case 4:
        return section ? [g("辖区概况", [n, field("regionType", "辖区类型"),
          field("governor", "长官"),
          field("officialPosition", "主官职衔"),
          ...has("governorOffice","主官官位",2), ...named(x,"commander","驻防统帅"),
          ...extra(x,"factionName",field("factionName","所属势力")),
          ...extra(x,"capitalChildId",field("capitalChildId","治所（仅下辖地区）",2)),
          ...bounded("prosperity","繁荣"), ...bounded("minxinLocal","民心"), ...bounded("corruptionLocal","腐败"),
          text("description", "地方记述")]),
          g("下辖地区", children("",x,x.name), "在概况中选择下辖地区，可联动舆图更名、改隶或调整归属。原始编号不需重填。")] : [g("城邑概况", [n, field("type", "类别"), large("population", "人口"), fac, text(key(x, "description", "note", "desc"), "城邑记述")]),
          g("城防与舆图", [field("walls", "城防", 3),
          field("region", "所属地区（原文）", 3),
          ...present(x,"regionId") || present(x,"mapRegionId") || arr("map.regions").length || arr("mapData.regions").length ?
            [field(present(x,"regionId")||present(x,"mapRegionId")?key(x,"regionId","mapRegionId"):
              arr("cities").some(c=>present(c,"mapRegionId"))&&!arr("cities").some(c=>present(c,"regionId"))?"mapRegionId":"regionId","对应地块",3)] : []],
          "地区原文与地块编号分开保留。要改边界或归属，请打开舆图。")];
      case 5:
        return [g("开局国库", [...["Money", "Grain", "Cloth"].map((k2, i) => large("guoku.initial" + k2, "存" + money[i])), text("guoku.historicalContext", "度支说明")], "按剧本原有计量单位填写。"),
          g("编户与人口", [large("populationConfig.initial.nationalHouseholds", "户数（户）"), large("populationConfig.initial.nationalMouths", "口数（人）"), large("populationConfig.initial.nationalDing", "丁口（丁）"), heading(large("populationConfig.initial.hiddenPopulation", "隐匿数（原卷口径）"),"隐匿底数"),
          text("populationConfig.initial.note", "人口说明")]),
          g("经济与赋税", [...(econ.unit && typeof econ.unit==="object" ? ["money","grain","cloth"].flatMap((u,i)=>
          extra(econ.unit,u,field("economyConfig.unit."+u,money[i]+"单位"))) :
          [field("economyConfig." + key(econ, "currency", "unit"), "币制")]), large("economyConfig.baseIncome", "基础收入"),
          num("economyConfig.taxRate", "税率（0 至 1）", 0, 1), ...flag("economyConfig.enabled","启用经济"),
          ...extra(econ,"tributeRatio",num("economyConfig.tributeRatio","上缴比例",0,1)),
          ...extra(econ,"inflationRate",field("economyConfig.inflationRate","通胀率")),
          ...extra(econ,"tradeSystem",text("economyConfig.tradeSystem","贸易制度")),
          text("economyConfig.description", "经济概况")], "税率和上缴比例填小数，例如 0.1 表示一成。")];
      case 6:
        return [g("军籍", [n, field("armyType", "军种"),
          field("commander", "统帅"), large("soldiers", "兵额"), field(key(x, "garrison", "location"), "驻地", 2), fac,
          ...extra(x,"commanderTitle",field("commanderTitle","统帅头衔",2)), ...bind("payingFactionId"), ...bind("ownerFactionId"),
          ...bounded("payArrearsMonths","欠饷月数",0,Number.MAX_SAFE_INTEGER),
          ...has("militarySystemId","适用兵制",2), ...(!present(x,"militarySystemId") ? has("systemId","适用兵制",2) : []),
          ...has("loyaltyAttribution","效忠对象"),
          text(key(x, "description", "desc", "activity"), "部伍记述")],
          "统帅、驻地、建制归属与出饷分别核对。改任统帅不会同时改写头衔或人物档案。"),
          g("军心训练", [num("morale", "士气"),
          num("training", "训练"),
          num("loyalty", "忠诚"), ...extra(x,"control",num("control","掌控")),
          ...extra(x,"quality",field("quality","军队素质")), ...extra(x,"equipmentCondition",field("equipmentCondition","装备状况"))]),
          g("全卷军制", [text("@military.systemDesc", "军制"),
          text("@military.supplyDesc", "补给制度"), ...extra(sc.military,"battleDesc",text("@military.battleDesc","战法记述"))])];
      case 7:
        return [g("事件纪要", [n, field("type", "载入类型"),
          field("category", "题材标签"),
          field("importance", "轻重"), text(key(x, "description", "desc"), "事件记述")],
          "载入类型区分历史、随机、条件等事件；题材标签记外蕃、地方事由等线索。两者分别保存，不必填成同一个值。"),
          g("触发结果", [...extra(x,"triggerTurn",num("triggerTurn","触发回合",0,1e9)),...flag("triggered","已经触发"),
          ...flag("historical","史实事件"), ...flag("isOpeningEvent","开局事件"),text("trigger", "触发条件"), text("effect", "事件影响"), ...extra(x,"narrative",text("narrative","叙事")),
          ...extra(x,"aiHint",text("aiHint","推演提示"))]),
          g("关联条目", [field("linkedChars","相关人物",3),field("linkedFactions","相关势力",3),
          ...(present(x,"actors") && JSON.stringify(x.actors)!==JSON.stringify(x.linkedChars) ? [field("actors","参与人物",3)]:[]),
          ...extra(x,"affectedRegion",field("affectedRegion","涉及地区（原文）",3)),
          ...extra(x,"chainNext",field("chainNext","后续事件（原文）",3)),
          ...["characterId","targetCharacterId","factionId","targetFactionId","officeId","armyId","targetArmyId","cityId","regionId","nextEventId"].flatMap(bind)],
          "名单可多选，旧值会保留；触发条件和影响仍按原文编写。")];
      case 8: {
        let vp = isArray("variables") ? ["variables"] : Object.keys(sc.variables || {}).filter((k2) => safePart(k2) && isArray("variables." + k2)).map((k2) => "variables." + k2);
        const orders = arr("imperialEdicts").flatMap((o,i)=>{
          if (!o || typeof o!=="object") return [];
          const p="imperialEdicts."+i+".";
          const main=key(o,"content","text","description");
          return [heading(text(p+main,"诏令原文"),"初始诏令 "+(i+1)),
            ...extra(o,"title",field(p+"title","题名",3)),
            ...extra(o,"issuer",field(p+"issuer","颁发者（原文）",2)),
            ...extra(o,"target",field(p+"target","对象（原文）",3)),
            ...extra(o,"condition",field(p+"condition","生效条件",3)),
            ...extra(o,"priority",field(p+"priority","优先级")),
            ...extra(o,"startTurn",num(p+"startTurn","起始回合",0,1e9)),
            ...extra(o,"endTurn",num(p+"endTurn","终止回合",0,1e9)), ...flag(p+"secret","保密")];
        });
        const groups = ["influenceGroups",isArray("offendGroups")?"offendGroups":"offendGroups.groups"].flatMap(key=>{
          const label=key==="influenceGroups"?"影响集团":"得罪集团";
          const rows=arr(key).flatMap((o,i)=>{
            if (!o || typeof o!=="object") return [];
            const p=key+"."+i+".";
            const keyList=(k,label)=>Array.isArray(o[k]) ? [field(p+k,label,3)] :
              typeof o[k]==="string" ? [text(p+k,label+"（原文）")] : [];
            return [heading(field(p+"name","集团名",3),label+" "+(i+1)),
              ...named(o,"leader","首领",p),...named(o,"chief","主事",p),
              ...keyList("leaders","主事名单"),...keyList("members","成员"),...keyList("keyMembers","骨干"),
              ...keyList("keyOffices","关键官职"),...extra(o,"description",text(p+"description","记述")),
              ...extra(o,"initialInfluence",num(p+"initialInfluence","初始影响")),
              ...extra(o,"initialCohesion",num(p+"initialCohesion","初始凝聚"))];
          });
          return rows.length ? [g(label,rows,"原卷的名单和文字分别保存，规则、阈值与个人归属不随之改动。")] : [];
        });
        return [g("全局规则", isArray("globalRules") ? arr("globalRules").map((x2, i) => text("globalRules." + i, "规则 " + (i + 1))) : [text("globalRules", "全局规则")], isArray("globalRules") ? "各条规则独立编辑，保存时保留原有顺序。" : "按原剧本保留为整段文本。"),
          g("分项规则", [...isArray("rules") ? arr("rules").map((_, i) => text("rules." + i, "准则 " + (i + 1))) : typeof sc.rules === "string" ? [text("rules", "分项规则")] : [text("rules.base", "基本准则"),
          text("rules.economy", "经济推演"),
          text("rules.diplomacy", "外交推演"),
          text("rules.combat", "战争推演"), ...val("rules.characters") != null ? [text("rules.characters", "人物推演")] : [],
          ...Object.keys(sc.rules||{}).filter(x=>safePart(x)&&!["base","economy","diplomacy","combat","characters"].includes(x) &&
            typeof sc.rules[x]==="string").map((x,i)=>text("rules."+x,"自定义 · "+locale.bucket(x,i)))]]),
          g("推演变量", vp.flatMap(path => arr(path).flatMap((v,i) => {
            if (!v || typeof v !== "object" || !("name" in v || "initial" in v || "value" in v)) return [];
            const prefix=path+"."+i+".", main=present(v,"initial")?"initial":present(v,"value")?"value":"";
            const bounds=boundsOf(v);
            const value=main && (typeof v[main]==="boolean" ? d(prefix+main,"初始值","bool") :
              bounds && bounds.min<=bounds.max ? num(prefix+main,"初始值",bounds.min,bounds.max) : field(prefix+main,"初始值"));
            const category=({"variables.base":"基础变量","variables.other":"其他变量","variables.formulas":"公式"})[path]||"变量";
            const title=category+" "+(i+1);
            const rows=[...present(v,"name") ? [field(prefix+"name","变量名",2)] : [],...value?[value]:[],
              ...["unit","cat","axis","linkedFaction"].flatMap((key,j)=>extra(v,key,field(prefix+key,
                ["单位","类别","类别","关联势力"][j],key==="linkedFaction"?2:1))),
              ...flag(prefix+"visible","显示"),...flag(prefix+"inversed","反向显示"),...flag(prefix+"inverse","反向显示"),
              ...extra(v,"desc",text(prefix+"desc","变量说明"))];
            if (rows.length) rows[0].push(title);
            return rows;
          })), isArray("variables") ? "数值以本卷上下限为准。" : "各类变量分表保存，不合并。"),
          ...(orders.length ? [g("初始诏令",orders,"仅修改开局已有的诏令，不执行诏令。对象可为群体或事由，不限人物。")] : []),...groups];
      }
    }
  }
  window.TM = window.TM || {};
  window.TM.ScrollFields = { searchText, searchTokens, boundsOf, dict, groupIds, faces, groups, buckets, at, checkedValue, safePart, options, suggestions, integer, rawNumber, rangeText, canPatch: (r) => roots.has(r) };
})(window);
