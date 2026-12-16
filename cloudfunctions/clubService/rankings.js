module.exports=db=>async event=>{
  const categories={all:null,wen:'文官 · 包时娱乐',wu:'武官 · 保底护航'};
  const category=event.category||'all';
  if(!Object.prototype.hasOwnProperty.call(categories,category))throw Error('排行榜分类无效');
  const match={status:'completed'};if(categories[category])match.category=categories[category];
  // Aggregate all eligible orders before limiting; public results never include account IDs or contacts.
  const result=await db.collection('club_orders').aggregate().match(match)
    .group({_id:'$assignedOpenid',completedCount:db.command.aggregate.sum(1),orderAmount:db.command.aggregate.sum('$total')})
    .lookup({from:'club_staff_roles',localField:'_id',foreignField:'_id',as:'profile'})
    .unwind('$profile').match({'profile.role':'worker','profile.active':true})
    .sort({orderAmount:-1,completedCount:-1,_id:1}).limit(20)
    .project({_id:0,name:'$profile.name',category:'$profile.category',completedCount:1,orderAmount:1}).end();
  return {items:result.list.map((row,index)=>({rank:index+1,name:String(row.name||'俱乐部队友').slice(0,24),category:String(row.category||'未标注').slice(0,24),completedCount:row.completedCount,orderAmount:row.orderAmount,amountText:(Number(row.orderAmount||0)/100).toFixed(2)})),category,updatedAt:new Date().toISOString(),includesTestOrders:true};
};
