/* 院方第 1～4 题。床旁访视和无患者的手术室准备各包含两题。 */
(function(){
  const bank=window.CLINICAL_QUESTIONS;
  function stage(number,id,name,scene,tab){
    return {id,number,name,short:name,scene,tab,
      location:scene==='ward'?'病房床旁':'手术室 · 麻醉前准备',
      question:'考题 '+number+' · '+bank[number].text,reference:bank[number].reference};
  }
  window.CASE_LC.preop={stages:[
    stage(1,'visit','麻醉前访视','ward','case'),
    {...stage(2,'assessment','ASA 分级','ward','anes'),answerLabel:'分级依据',
      fields:[{id:'asa',label:'ASA 分级',options:['Ⅰ 级','Ⅱ 级','Ⅲ 级','Ⅳ 级'],expected:'Ⅲ 级'}]},
    stage(3,'plan','麻醉方式选择','preparation','anes'),
    stage(4,'management','麻醉管理要点','preparation','anes')
  ]};
})();
