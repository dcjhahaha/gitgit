const {createHash}=require('crypto');

module.exports=db=>{
  const staff=db.collection('club_staff_roles');
  // Public references are scoped to the customer. The directory returns no WeChat identity.
  const publicId=(customer,id)=>createHash('sha256').update(JSON.stringify([customer,id])).digest('hex');
  const supports=(worker,pricing)=>worker.category==='文官和武官'||!['文官','武官'].includes(worker.category)||worker.category===(pricing==='hour'?'文官':'武官');
  const eligible=(worker,customer,pricing)=>worker._id!==customer&&worker.role==='worker'&&worker.active===true&&worker.acceptingOrders!==false&&supports(worker,pricing);

  async function readPage(page,size){
    return (await staff.where({role:'worker',active:true}).orderBy('_id','asc').skip(page*size).limit(size+1).get()).data;
  }
  async function list(customer,event,product){
    const page=event.page??0;
    if(!Number.isSafeInteger(page)||page<0||page>9999)throw Error('陪玩页码无效');
    const rows=await readPage(page,20);
    const items=rows.slice(0,20).filter(worker=>eligible(worker,customer,product.pricing)).map(worker=>({
      id:publicId(customer,worker._id),name:worker.name||'俱乐部打手',category:worker.category||'未标注'
    }));
    return {items,hasMore:rows.length>20,page};
  }
  async function resolve(customer,id){
    if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw Error('陪玩选项无效，请重新选择');
    for(let page=0;page<=9999;page++){
      const rows=await readPage(page,20);
      const match=rows.slice(0,20).find(worker=>publicId(customer,worker._id)===id);
      if(match)return match._id;
      if(rows.length<=20)break;
    }
    throw Error('陪玩不可接单，请重新选择');
  }
  return {list,resolve,supports};
};
