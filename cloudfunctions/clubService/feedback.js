module.exports=db=>{
  const collection=db.collection('club_feedback');
  async function read(ref){try{return (await ref.get()).data||null;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))return null;throw e;}}
  function text(value){const s=typeof value==='string'?value.trim():'';if(s.length<5||s.length>500)throw Error('反馈内容或回复需为 5 至 500 字');return s;}
  return async(event,openid,role)=>{
    if(event.action==='submitFeedback'){
      const content=text(event.content),requestId=String(event.requestId||'');
      if(!/^[a-zA-Z0-9_-]{10,40}$/.test(requestId))throw Error('反馈请求编号无效');
      const id='FB_'+openid+'_'+requestId;
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_feedback').doc(id),existing=await read(ref);
        if(existing){if(existing.ownerOpenid!==openid||existing.content!==content)throw Error('反馈请求已变化，请刷新后重试');return;}
        const now=new Date().toISOString();await ref.set({data:{ownerOpenid:openid,content,status:'pending',reply:'',createdAt:now,updatedAt:now}});
      });
      return {id};
    }
    if(event.action==='feedbackList'){
      const scope=event.scope||'mine',page=Number(event.page||0);
      if(!['mine','admin'].includes(scope)||!Number.isSafeInteger(page)||page<0)throw Error('反馈查询参数无效');
      if(scope==='admin'&&role?.role!=='admin')throw Error('需要管理权限');
      const query=scope==='admin'?collection:collection.where({ownerOpenid:openid});
      const result=await query.orderBy('createdAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
      return {items:result.data.slice(0,20).map(item=>({_id:item._id,content:item.content,status:item.status,reply:item.reply||'',createdAt:item.createdAt,updatedAt:item.updatedAt})),hasMore:result.data.length>20};
    }
    if(event.action==='replyFeedback'){
      if(role?.role!=='admin')throw Error('需要管理权限');
      const reply=text(event.reply),id=String(event.id||'');if(!/^FB_[a-zA-Z0-9_-]{10,160}$/.test(id))throw Error('反馈编号无效');
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_feedback').doc(id),item=await read(ref);
        if(!item||item.status!=='pending'||item.updatedAt!==event.expectedUpdatedAt)throw Error('反馈已处理或已变化，请刷新');
        await ref.update({data:{reply,status:'replied',repliedBy:openid,updatedAt:new Date().toISOString()}});
      });return {replied:true};
    }
    throw Error('未知反馈操作');
  };
};
