// 题源均指向勘误后的药理学原题。专项修订不改变原题库与答题键。
(() => {
  'use strict';

  // 原题编号、入选理由、易错点。顺序即答题卡顺序。
  const singles = [
    ['p01-04', '递质如何失活决定哪一步可以被药物干预。', '先看递质。乙酰胆碱靠水解，去甲肾上腺素主要靠再摄取。'],
    ['p02-08', '把毛果芸香碱的多种眼部效应拆到具体肌肉。', '题眼是“牵拉巩膜突”。缩瞳也会发生，但由另一块肌肉完成。'],
    ['p03-01', '题库多次从症状、机制和解救考有机磷中毒。', '看清“复活”与“抑制”。继续抑制胆碱酯酶会加重递质堆积。'],
    ['p03-06', '同一种递质作用到不同器官，效应方向可能相反。', '看清“不包括”。心脏M受体激动时，窦房结起搏频率下降。'],
    ['p04-08', '把外周体征和中枢表现合在一起辨认中毒。', '同时看瞳孔、体温和心率，单看烦躁幻觉容易误选。'],
    ['p04-13', '跨章考查解毒药能覆盖哪些症状。', '肌束颤动来自运动终板，和出汗、流涎的受体不同。'],
    ['p05-02', '肌松药分类的分界在运动终板发生了什么。', '先激动后持续去极化与竞争性阻断都可肌松，起点不同。'],
    ['p06-07', '情境选药要同时处理气道痉挛与循环障碍。', '只比较升压强度会漏掉支气管舒张这一要求。'],
    ['p06-12', '受体阻断前后的血压方向是检验机制理解的典型问法。', '要让舒血管效应占优势，须先去掉缩血管分量。'],
    ['p06-13', '用复苏后的血压和休克病因判断升压药。', '无尿需要评估肾灌注，不能见到无尿就改选多巴胺。'],
    ['p07-06', '同类药按作用时程与给药途径再区分。', '留意“择期、口服、提前”。术前准备与临时控制血压不同。'],
    ['p07-10', '受体谱可串联自主神经和降压药两章。', '非选择性β阻断通常指同时阻断β₁和β₂，不能据此推出也阻断α。'],

    ['p08-01', '用一种弱酸性药物检验尿液酸碱度与排泄的关系。', '先判断解离方向，再判断能否跨膜返回血液。题目只问排泄原理。'],
    ['p08-04', '镇静药和抗癫痫药两章都考持续状态的初始治疗。', '同时满足药物分类、已有静脉通路和复苏条件，不能只看能否镇静。'],
    ['p09-04', '从药物结构和通道靶点反推抗癫痫代表药。', '“可用于”与“首选”有区别，别忽略局灶性发作的限定。'],
    ['p10-04', '用联合用药解释血脑屏障和外周代谢。', '减少外周转化，才能让更多前体入脑。区分前体与多巴胺。'],
    ['p11-01', '辨认抗抑郁药与抗精神病药、抗焦虑药的代表。', '题目限定再摄取抑制，不能只凭药物能影响情绪来选。'],
    ['p11-02', '同一受体在不同通路产生不同不良反应。', '多巴胺原本抑制催乳素，阻断后要反向推理。注意题干问“不属于”。'],
    ['p12-10', '将阿片中毒的体征组合与特异性拮抗药配对。', '缩瞳并不特异，合并呼吸显著减慢和昏迷才有区分力。'],
    ['p13-03', '同一靶点能解释抗炎获益和胃黏膜损伤。', '注意题目问保护屏障受损，优先找保护性介质减少的选项。'],
    ['p13-06', '儿童用药风险可转写为典型综合征识别题。', '抓住感染背景和脑、肝同时受累，不要只看器官名称。'],

    ['p14-06', '将抗心律失常药分型与室性心律失常对应。', '先用ⅠB排除同为钠通道阻滞药的ⅠA和ⅠC类。'],
    ['p14-10', '将心电图线索、房室结与具体药物类别联系起来。', '规则、窄QRS、稳定三项限定缺一不可，别套到不明宽QRS心动过速。'],
    ['p15-12', '利尿药的作用部位和转运体需要成对记忆。', '髓袢升支粗段和远曲小管的转运体相差一个钾及一个氯。'],
    ['p16-13', '将降压药、利尿药和少尿叠加分析。', '不要凭“利尿药”三个字判断排钾，先看是否拮抗醛固酮。'],
    ['p16-17', '合并症选药需识别能改变选择的临床条件。', '持续白蛋白尿和无禁忌是题干关键。不能把结论外推到所有糖尿病患者。'],
    ['p17-02', '强心苷的直接作用和后续血流动力学变化容易混在一起。', '沿着钠钾泵、细胞内钙、收缩力的顺序找最早的心肌效应。'],
    ['p17-13', '同一药物治疗心衰和控制房颤心室率考点不同。', '目标是减少传到心室的冲动，心房仍可处于颤动状态。'],
    ['p18-05', '从静脉容量、前负荷一路推到室壁张力。', '反射性心率加快可以发生。题目问“没有”，别把代偿反应排掉。'],
    ['p18-13', '按冠脉痉挛和劳力诱发两种机制区分用药。', '仅凭降低耗氧量选药会忽略冠脉痉挛可能加重。'],
    ['p19-02', '他汀的直接靶点和反馈调节常放在同一组选项里。', '合成受抑后肝细胞会增加LDL受体表达，注意方向。'],
    ['p19-11', '用联合调脂病例区分胆固醇合成与吸收。', '问“后者”，先明确要定位的是加用的药。'],
    ['p20-02', '阿司匹林跨章出现，血小板效应需要定位到介质。', '血小板TXA₂促聚集，内皮PGI₂抑聚集，勿把来源对调。'],
    ['p20-03', '从起效环节区分抗凝药，排除直接抑制与合成抑制。', '肝素需要借助内源性抗凝蛋白，留意“直接”二字。'],
    ['p20-08', '把抗凝药过量与特异拮抗药配对。', '维生素K只对应特定抗凝机制，不能作为所有抗凝药的解药。'],

    ['p21-04', '同一病例同时出现激素的治疗效应与精神不良反应。', '题目问躁狂。血压回升由另一种效应解释。'],
    ['p21-07', '长期用药的负反馈能串起停药风险和减量原则。', '区分原病反跳与肾上腺功能不全，两者都可能在减得过快时出现。'],
    ['p22-03', '甲状腺激素合成、储存、释放是三个可分开的步骤。', '已有储备仍能释放，这解释了为什么作用不会马上显现。'],
    ['p23-06', '根据餐后血糖和消化环节区分口服降糖药。', '先定位小肠刷状缘，排除以改善胰岛素敏感性为主的药物。'],

    ['p24-01', '抗菌谱是理解各类抗菌药覆盖差异的基础。', '一种药覆盖的菌种多，不能说明对某一种菌的效力更强。'],
    ['p25-07', '按作用部位给五类抗菌药归类。', '分清肽聚糖交联与肽链延伸，一个发生在细胞壁合成中，一个发生在核糖体上。'],
    ['p25-14', '把头孢菌素代际、抗菌范围和肾功能放在同一题考查。', '先限定第三代头孢菌素，再看药敏。不能把同代药的抗菌谱一概而论。'],
    ['p25-16', '同一药物换给药途径后，局部与全身暴露不同。', '留意“通常”。炎症时的吸收例外不能代替一般规律。'],
    ['p26-01', '蛋白质合成抑制剂需要进一步辨认核糖体亚基。', '按药物类别定位，药名中都有“霉素”不能说明作用部位相同。'],
    ['p27-09', '从摄取条件解释氨基糖苷类的抗菌盲区。', '革兰染色与需氧性是两个维度，题干问哪一整类均无效。'],
    ['p27-19', '按代表药识别需要共同关注的两类器官毒性。', '同时检查类别和毒性组合，不能凭药名后缀归类。'],
    ['p29-01', '把核酸合成抑制与叶酸代谢抑制分开。', '回旋酶和拓扑异构酶Ⅳ都参与细菌DNA代谢，注意选项中的靶酶。'],
    ['p29-20', '复方抗菌药是连续阻断同一代谢途径的典型例子。', '先找药效上的互补。半衰期相近便于配伍，不能解释抗菌增效。'],
    ['p30-06', '从抗结核药的酶诱导作用推断合用药的浓度变化。', '诱导代谢通常会降低相关底物的暴露量，别和抑酶弄反。'],
    ['p30-09', '把抗结核代表药与核酸合成的特定步骤配对。', '看清酶名称中的产物是RNA，题目考转录。'],
  ];

  // 判断题取自另一组原题。每题只变换一个命题，独立给出判定、解析与纠错。
  const judges = [
    ['p01-03', '去甲肾上腺素在神经末梢合成时，起始原料是酪氨酸。', true,
      '合成顺序是酪氨酸、多巴、多巴胺、去甲肾上腺素。', '递质合成常换成前体排序来考。', '多巴胺是直接前体，酪氨酸才是起点。'],
    ['p03-02', '机械性尿路梗阻引起的尿潴留适合用新斯的明治疗。', false,
      '机械性尿路梗阻禁用新斯的明。增强膀胱收缩不能消除机械性阻塞。', '一道禁忌题可以检验能否按病因区分尿潴留。', '排出通道受阻和逼尿肌收缩乏力要分开。'],
    ['p04-05', '房角狭窄者使用阿托品散瞳可能诱发急性闭角。', true,
      '易感眼散瞳时周边虹膜可堵塞房角，使房水流出受阻、眼压急升。', '考查眼部反应如何转化为用药风险。', '风险与房角结构有关，别把所有青光眼混作一类。'],
    ['p05-05', '琥珀胆碱可使血钾降低。', false,
      '琥珀胆碱可升高血钾。骨骼肌细胞内的钾外流，血中钾浓度随之上升。', '肌松药常把离子变化改成反向命题。', '细胞内丢钾时要从血液一侧判断浓度。'],
    ['p06-20', '异丙肾上腺素是选择性β₁受体激动药。', false,
      '异丙肾上腺素同时激动β₁和β₂受体，属于非选择性β受体激动药。', '从心脏和支气管两种效应反推受体谱。', '能加快心率不代表只作用于β₁。'],
    ['p07-02', '支气管哮喘是普萘洛尔的禁忌证。', true,
      '普萘洛尔阻断支气管平滑肌β₂受体，可诱发或加重支气管痉挛。', '非选择性阻断药的气道风险在多章出现。', '题目限定普萘洛尔，勿把不同选择性的药混为一谈。'],
    ['p08-07', '苯二氮䓬类主要通过促进突触前膜释放GABA产生催眠作用。', false,
      '苯二氮䓬类在GABA-A受体上发挥正向别构调节，增强已有GABA的抑制作用。', '同一抑制性递质可从释放、降解、受体调节三处设问。', '神经传递增强并不等于递质释放增多。'],
    ['p09-08', '长期使用苯妥英钠可出现牙龈增生。', true,
      '牙龈增生是苯妥英钠有辨识度的不良反应，长期用药时可出现。', '抗癫痫药常用特征性不良反应反推药名。', '增生指牙龈组织变化，要和牙齿着色区分。'],
    ['p10-09', '苯海索通过直接激动中枢D₂受体改善帕金森病症状。', false,
      '苯海索阻断中枢M胆碱受体，减弱纹状体胆碱能作用。', '同一疾病可通过不同递质系统干预。', '直接激动多巴胺受体的代表药是溴隐亭。'],
    ['p14-11', '胺碘酮的Ⅲ类抗心律失常作用表现为延长心肌复极过程。', true,
      '抑制复极相关钾电流使复极延迟，动作电位时程和有效不应期延长。', '用电生理效应区分抗心律失常药物分型。', '它还有多通道作用，题干只问Ⅲ类效应。'],
    ['p15-11', '氢氯噻嗪可减少尿钙排泄。', true,
      '噻嗪类增加肾小管对钙的重吸收，进入终尿的钙减少。', '可把结石病例还原为钙排泄方向题。', '排钠增多不代表排钙也增多。'],
    ['p16-18', '哌唑嗪的典型首剂现象是直立时血压升高。', false,
      '典型首剂现象是直立性低血压。α₁受体阻断削弱站立时的血管收缩代偿。', '把降压药的特殊反应落到体位变化。', '初次用药后的晕厥和突然停药后的反跳升压发生时间不同。'],
    ['p17-01', '低钾血症会降低心肌对地高辛毒性的敏感性。', false,
      '低钾会增加心肌对地高辛毒性的敏感性。细胞外钾减少时，地高辛与钠钾泵结合增强。', '用电解质变化串联排钾利尿药与强心苷中毒。', '题目问中毒的诱因，别与急性大量中毒后的血钾变化混淆。'],
    ['p19-01', '洛伐他汀与吉非贝齐合用会增加横纹肌溶解风险。', true,
      '二者合用可增加严重肌病和横纹肌溶解风险，应避免这一组合。', '调脂联用病例反复考到肌肉损伤。', '监测肌酸激酶不能消除这组药物的相互作用。'],
    ['p22-01', '甲巯咪唑治疗期间出现发热、咽痛，应警惕粒细胞缺乏症。', true,
      '粒细胞缺乏是甲巯咪唑可能引起的严重血液系统不良反应，感染表现可成为警示。', '将严重不良反应转换为早期识别题。', '发热咽痛是警示线索，确诊仍需血细胞计数。'],
    ['p23-04', '磺酰脲类通过开放胰岛β细胞膜上的ATP敏感性钾通道促进胰岛素释放。', false,
      '磺酰脲类关闭ATP敏感性钾通道，随后发生膜去极化、钙内流和胰岛素释放。', '口服促泌药可逐步考查离子通道的开闭。', '先关闭钾通道，随后开放的是电压依赖性钙通道。'],
    ['p25-10', '亚胺培南复方中的西司他丁主要抑制细菌β-内酰胺酶。', false,
      '西司他丁抑制人体肾脏去氢肽酶Ⅰ，减少亚胺培南在肾内的水解。', '不同复方都可保护主药，最易混的是被抑制的酶。', '克拉维酸抑制的是细菌酶，西司他丁针对宿主酶。'],
    ['p28-01', '氯霉素引起的再生障碍性贫血属于可预测的剂量依赖性毒性。', false,
      '氯霉素相关再生障碍性贫血难以预测，与剂量无明确关系。', '把同一药的两种造血系统毒性拆开辨认。', '与剂量相关且通常可逆的是另一种骨髓抑制。'],
    ['p29-19', '碱化尿液可增加磺胺嘧啶在尿中的溶解度。', true,
      '磺胺嘧啶在酸性尿中溶解度较低，提高尿液pH可减少结晶析出。', '从酸碱度推到药物结晶这一不良反应。', '题目问尿中溶解度，不能据此推断抗菌活性增强。'],
    ['p30-10', '异烟肼引起的周围神经病变与维生素B₆缺乏有关。', true,
      '异烟肼干扰维生素B₆代谢，功能性缺乏可表现为手足麻木等周围神经症状。', '抗结核药适合按受累器官和相关维生素配对。', '手足麻木提示周围神经受累，辨色障碍则要想到视神经。'],
  ];

  // 按病例摘要重新标注。药物分类、一般用药条件等单句问法归入 A1。
  const cases = new Set(['p03-01', 'p04-08', 'p06-13', 'p12-10', 'p16-13', 'p16-17', 'p19-11', 'p21-04']);
  const clarifications = {
    'p06-12': {
      explanation: '酚妥拉明阻断α受体后，肾上腺素的缩血管作用减弱，β₂介导的舒血管作用可占优势，使升压反应转为降压。心脏的β₁受体仍可受到激动。',
    },
    'p07-10': {
      explanation: '拉贝洛尔既阻断α₁受体，又非选择性阻断β受体。前者降低外周血管阻力，后者可减弱反射性心动过速。其余选项均缺少这种α₁阻断作用。',
    },
    'p17-02': {
      explanation: '强心苷抑制心肌细胞膜上的钠钾泵，使细胞内可用于收缩的钙增加，产生正性肌力作用。减慢心率还可由迷走神经作用增强所致，不能简单归为收缩力增强的后果。',
    },
    'p23-06': {
      stem: '下列哪种药物通过抑制小肠刷状缘α-葡萄糖苷酶，延缓糖类消化并减缓餐后血糖升高？',
      explanation: '阿卡波糖抑制小肠刷状缘α-葡萄糖苷酶，使寡糖和双糖分解成可吸收单糖的速度减慢，从而降低餐后血糖峰值。',
      trap: '二甲双胍也可能减慢小肠葡萄糖吸收。区分两者要看题干指定的酶和消化步骤。',
    },
    'p27-19': {
      explanation: '庆大霉素属于氨基糖苷类，可引起肾毒性和耳毒性。用药期间需关注肾功能及听力、前庭功能的变化。阿奇霉素属于大环内酯类。',
    },
    'p29-20': {
      explanation: '磺胺甲噁唑抑制细菌二氢蝶酸合成酶，甲氧苄啶抑制二氢叶酸还原酶。两药依次阻断叶酸代谢的两个环节，发挥协同抗菌作用，对部分敏感菌可呈杀菌作用。',
    },
  };

  // 仅在答后提供查阅链接。原题和解析离线可用。
  const references = {
    'p29-20': ['MSD 手册', 'https://www.msdmanuals.com/professional/infectious-diseases/bacteria-and-antibacterial-medications/trimethoprim-and-sulfamethoxazole'],
    'p03-01': ['MSD 手册', 'https://www.msdmanuals.com/professional/injuries-poisoning/poisoning/organophosphate-poisoning-and-carbamate-poisoning'],
    'p06-07': ['英国复苏委员会', 'https://www.resus.org.uk/sites/default/files/2021-05/Emergency%20Treatment%20of%20Anaphylaxis%20May%202021_0.pdf#page=28'],
    'p06-13': ['SSC 成人脓毒症指南', 'https://www.sccm.org/SCCM/media/SCCM/PDFs/SSC-Adult-Quick-Guide-Infographic-2026.pdf#page=1'],
    'p08-04': ['美国癫痫学会指南', 'https://pubmed.ncbi.nlm.nih.gov/26900382/'],
    'p12-10': ['CDC', 'https://www.cdc.gov/overdose-prevention/reversing-overdose/about-Naloxone.html'],
    'p14-10': ['AHA 成人高级生命支持', 'https://cpr.heart.org/en/resuscitation-science/cpr-and-ecc-guidelines/adult-advanced-life-support'],
    'p16-17': ['KDIGO 指南', 'https://kdigo.org/wp-content/uploads/2023/12/KDIGO-2022-Diabetes-Guideline.pdf#page=21'],
  };
  const labels = {
    'p06-12': '5725a519-3ad6-7e5e-e063-6394a90a111f',
    'p07-10': '733d6e32-ac90-4796-bf25-9d5887c897a5',
    'p23-06': 'd1b627e1-d78d-47dd-93f5-2bf4998466ba',
    'p27-19': '84f6eb1c-a287-489a-8c3e-aa5954cf1992',
    'p02-08': '189762b1-608a-4240-b1b5-0db3278224bb',
    'p03-02': '6080b3f2-526e-5920-e063-6394a90afb6d',
    'p05-05': '42aba196-ccd8-4479-b95c-85811e913c12',
    'p07-02': '89331052-2648-46c6-8d4c-7934ab1ee683',
    'p09-08': 'df0bf42b-ce9a-42c3-8c24-46f1ea3bd214',
    'p11-02': 'e9d6a9e9-ba25-4c25-9b03-25897a3ac5f3',
    'p13-06': 'c550b92e-de54-4599-9534-bd3022b0a86d',
    'p17-01': 'e23bf2a6-1c24-44c4-8135-e469900f84b2',
    'p17-02': '2620c791-109a-428b-ae10-0803d3be113a',
    'p17-13': 'dba3b3f7-3ff2-4996-8653-b0e54a398bf9',
    'p19-01': 'a4f02fa1-3281-46fa-bd52-323e2644b6f8',
    'p20-08': '2edf6d35-5cf3-b7ff-e063-6394a90a4f33',
    'p22-01': '490f168f-c703-5497-e063-6294a90ade87',
    'p25-10': '46f54df9-5afe-430c-aa19-0d84c2044b0b',
    'p25-14': '112c5457-8d71-49f5-b531-9761d7d38c93',
    'p28-01': 'aed29594-211d-49ef-813f-131975a8d0e3',
  };
  for (const [id, set] of Object.entries(labels)) {
    references[id] = ['DailyMed 说明书', 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + set];
  }

  window.createPharmaSprint = (subject, esc) => {
    const source = new Map(subject._allQuestions.map(q => [q.id, q]));
    const list = [
      ...singles.map(([id, why, trap]) => ({
        ...source.get(id), type: cases.has(id) ? 'A2' : 'A1', why, trap, ...clarifications[id],
      })),
      ...judges.map(([id, stem, truth, explanation, why, trap]) => ({
        ...source.get(id), type: 'JUDGE', stem, answer: truth ? 'A' : 'B',
        options: ['正确', '错误'], explanation, why, trap,
      })),
    ];
    // Each attempt writes just its own key. Switching questions writes only the
    // cursor. A reset changes the namespace before the previous round is retired.
    const legacyKey = 'pharma_sprint_v1';
    const roundKey = 'pharma_sprint_v2';
    const prefix = round => roundKey + ':' + round + ':';
    const readRound = () => localStorage.getItem(roundKey) || 'initial';
    const answers = {};
    let position = 0;
    let round = 'initial';
    let unsaved = false;

    function refresh() {
      const previous = round;
      try {
        round = readRound();
        const base = prefix(round);
        let legacy;
        if (round === 'initial') {
          try { legacy = JSON.parse(localStorage.getItem(legacyKey)); } catch {}
        }
        const current = localStorage.getItem(base + 'current') || legacy?.current;
        position = Math.max(0, list.findIndex(q => q.id === current));
        for (const q of list) {
          const choice = localStorage.getItem(base + q.id) ?? legacy?.answers?.[q.id]?.choice;
          if (typeof choice === 'string' && choice.length === 1 && 'ABCDE'.slice(0, q.options.length).includes(choice)) {
            answers[q.id] = { choice };
          } else delete answers[q.id];
        }
        unsaved = false;
      } catch { unsaved = true; }
      return previous !== round;
    }
    refresh();

    function save(index, choice) {
      const id = list[index].id;
      try {
        // The other tab's storage event may still be queued, e.g. on resume.
        if (readRound() !== round) { refresh(); return false; }
        const base = prefix(round);
        if (choice) localStorage.setItem(base + id, choice);
        localStorage.setItem(base + 'current', id);
        if (readRound() !== round) { refresh(); return false; }
        unsaved = false;
      } catch { unsaved = true; }
      if (choice) answers[id] = { choice };
      position = index;
      return true;
    }

    function reset() {
      const old = prefix(round);
      const next = Date.now() + '-' + Math.random().toString(36).slice(2);
      try {
        if (readRound() !== round) { refresh(); return; }
        localStorage.setItem(roundKey, next);
        round = next;
        for (const q of list) localStorage.removeItem(old + q.id);
        localStorage.removeItem(old + 'current');
        localStorage.removeItem(legacyKey);
        unsaved = false;
      } catch { unsaved = true; }
      for (const q of list) delete answers[q.id];
      position = 0;
    }

    function onChange(notify) {
      function update() {
        const changedRound = refresh();
        notify(changedRound);
      }
      window.addEventListener('storage', ({ key }) => {
        if (!key || key === roundKey || (key === legacyKey && round === 'initial') ||
            key.startsWith(prefix(round))) {
          if (key === prefix(round) + 'current') {
            // Remember where to resume without moving the active tab.
            try {
              const id = localStorage.getItem(key);
              position = Math.max(0, list.findIndex(q => q.id === id));
            } catch { unsaved = true; }
          } else update();
        }
      });
      window.addEventListener('pageshow', e => { if (e.persisted) update(); });
    }

    function header() {
      const done = list.filter(q => answers[q.id]);
      const correct = done.filter(q => answers[q.id].choice === q.answer).length;
      const wrong = done.length - correct;
      const count = singles.length;
      const total = list.length;
      const complete = done.length === total;
      const singleDone = done.filter(q => q.type !== 'JUDGE').length;
      return `
        <header class="sprint-head">
          <div class="quiz-header">
            <div class="quiz-title-wrap">
              <h1>GPT帮你赌题</h1>
              <p role="status">${complete ? '本轮完成' : '已答'} ${done.length}/${total} · 答对 ${correct} · 错题 ${wrong}${done.length ? ' · 正确率 ' + Math.round(100 * correct / done.length) + '%' : ''}</p>
            </div>
            <div class="toolbar-controls">
              <button class="btn btn-outline btn-sm" data-sprint="single">单选 ${singleDone}/${count}</button>
              <button class="btn btn-outline btn-sm" data-sprint="judge">判断 ${done.length - singleDone}/${judges.length}</button>
              ${wrong ? '<button class="btn btn-outline btn-sm" data-sprint="wrong">重练错题</button>' : ''}
            </div>
          </div>
          <details>
            <summary>选题依据 · 药理学 30 章 · ${unsaved ? '暂时无法保存进度' : '本机独立保存'}</summary>
            <p>根据勘误后的 400 道题和 101 条章节要点，优先选反复出现的机制、病例选药、禁忌与易混药。前 50 题为精选单选，按病例摘要标注 A2，第 39 题细化了提问条件。后 20 题由另 20 道原题改编。供期末自测，不代表考试命中率。</p>
            <p>传出神经 18 题 · 中枢与镇痛 12 题 · 心血管、利尿与血液 19 题 · 内分泌 6 题 · 抗感染 15 题。</p>
            <p>点题型跳至该组未答题。以每题最近一次答案计分，重练只影响本专项。进度不参与同步和原题库统计。</p>
          </details>
        </header>`;
    }

    function notes(q) {
      const ref = references[q.id];
      return `<div class="sprint-notes">
        <p><strong>押题理由</strong> ${esc(q.why)}</p>
        <p><strong>易错点</strong> ${esc(q.trap)}</p>
        <p class="sprint-source">${q.type === 'JUDGE' ? '改编自' : clarifications[q.id]?.stem ? '题干细化' : clarifications[q.id] ? '解析修订' : '原题'} · 药理学 ${esc(q._chapterTitle)} · ${esc(q.id)}
          ${q.corrected ? ' · 原题已勘误' : ''}
          ${ref ? ` · <a href="${esc(ref[1])}" target="_blank" rel="noopener noreferrer">${esc(ref[0])} ↗</a>` : ''}
          ${q.id === 'p23-06' ? ' · <a href="https://pubmed.ncbi.nlm.nih.gov/27761984/" target="_blank" rel="noopener noreferrer">二甲双胍研究 ↗</a>' : ''}
        </p>
      </div>`;
    }

    function target(action, index) {
      if (action === 'wrong') {
        for (let step = 1; step <= list.length; step++) {
          const next = (index + step) % list.length;
          const q = list[next];
          if (answers[q.id] && answers[q.id].choice !== q.answer) return next;
        }
        return -1;
      }
      const matches = q => (action === 'judge') === (q.type === 'JUDGE');
      const next = list.findIndex(q => matches(q) && !answers[q.id]);
      return next >= 0 ? next : list.findIndex(matches);
    }

    return { list, answers, retry: null, save, reset, onChange, header, notes, target, get position() { return position; } };
  };
})();
