'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const c={};c.window=c;vm.createContext(c);
for(const f of ['scroll-locale.js','scroll-fields.js'])
  vm.runInContext(fs.readFileSync(path.join(web,'preview',f),'utf8'),c);
const F=c.TM.ScrollFields;
const authored={populationConfig:{initial:{nationalHouseholds:0,nationalMouths:100,nationalDing:27,hiddenPopulation:4,note:'原卷',overlay:{legacy:true}}}};
const w=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const cut=(a,b)=>{const i=w.indexOf(a),j=w.indexOf(b,i);assert(i>=0&&j>i);return w.slice(i,j)};
const frame=new Function('env',`
  const {t, val, scalar, str, studioDatum, studioNote, studioBookTitle, studioReadFacts, fieldHTML, E, btn}=env;
  const stockPaths=['Money','Grain','Cloth'].map(k=>'guoku.initial'+k);
  const bookResource=0;
  ${cut('  const fiscalFieldLabels=', '  function studioAssignment(')}
  ${cut('  function studioFiscalAmount(', '  function studioBookRead(')}
  return {studioReadFiscal,fiscalFieldHints,censusBasisNote};
`);
const common=frame({t:1,val:p=>F.at(authored,p),scalar:v=>v==null?'':String(v),str:p=>String(F.at(authored,p)||''),
  studioDatum:(_v,raw)=>raw,studioNote:s=>s,studioBookTitle:(_a,b)=>b,studioReadFacts:rows=>JSON.stringify(rows),
  fieldHTML:()=>'',E:s=>s,btn:()=>''});
const before=JSON.stringify(authored), fields=F.groups(authored,5,'',0)[1][1];
const shown=common.studioReadFiscal(fields);
assert.match(shown,/全国户籍底数/);assert.match(shown,/隐匿底数/);assert.match(shown,/正式游戏按各地合计户、口、丁/);
assert.equal(shown.split('</section>')[0].includes('hiddenPopulation'),false);
assert(shown.split('</section>')[1].includes('hiddenPopulation'));
assert.match(shown,/户数（户）","0"/);assert.match(shown,/原卷/);
assert.match(common.fiscalFieldHints['populationConfig.initial.hiddenPopulation'],/初始化时补入底账/);
assert.equal(fields[3][4],'隐匿底数');assert.equal(JSON.stringify(authored),before);
assert(!shown.includes('逃户'));
console.log('PASS: 户、口、丁底数与隐匿分列，零值和兼容字段保真；口径说明不冒充正式实报。');
