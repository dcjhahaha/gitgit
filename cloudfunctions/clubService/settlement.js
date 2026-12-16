const {createHash}=require('crypto');
const percent=10;
const payoutModes=['wechat_payment','club_balance'];
const channels=['wechat','alipay'];
const statuses=['pending','approved','paying','paid','rejected'];
const emptyWallet={available:0,frozen:0,earned:0,paidOut:0};
const key=(prefix,...parts)=>prefix+'_'+createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=Math.floor(Number.MAX_SAFE_INTEGER/100);

function quote(gross){
  if(!money(gross))return null;
  const fee=Math.round(gross*percent/100);
  return {gross,fee,net:gross-fee,percent};
}

function paid(order){
  return payoutModes.includes(order.paymentMode)&&order.paymentStatus==='paid'&&money(order.paidAmount)&&order.paidAmount>0&&
    typeof order.paymentReceiptId==='string'&&!!order.paymentReceiptId.trim();
}

async function read(ref){
  try{return (await ref.get()).data||null;}
  catch(error){if(/not exist|not found|-502005/i.test(error.message))return null;throw error;}
}

module.exports=(db)=>{
  const wallets='club_worker_wallets',credits='club_worker_settlements',requests='club_withdrawals';

  function estimate(order){
    return order.workerSettlement||quote(paid(order)?order.paidAmount:order.total);
  }

  async function writeWallet(ref,wallet,stamp){
    const fields={available:wallet.available,frozen:wallet.frozen,earned:wallet.earned,paidOut:wallet.paidOut};
    if(!Object.values(fields).every(money)||fields.earned!==fields.available+fields.frozen+fields.paidOut)throw Error('提现账单异常，请联系管理员');
    await ref.set({data:{...fields,updatedAt:stamp}});
  }

  async function credit(tx,order,stamp){
    if(!order.assignedOpenid||!paid(order))return null;
    const ledger=tx.collection(credits).doc(order._id);
    const old=await read(ledger);
    if(old)return old.amounts;
    const amounts=quote(order.paidAmount);
    const walletRef=tx.collection(wallets).doc(order.assignedOpenid);
    const wallet=await read(walletRef)||emptyWallet;
    await writeWallet(walletRef,{...wallet,available:wallet.available+amounts.net,earned:wallet.earned+amounts.net},stamp);
    await ledger.set({data:{workerOpenid:order.assignedOpenid,orderNo:order.orderNo||order._id,serviceName:order.serviceName||'订单服务',amounts,createdAt:stamp}});
    return amounts;
  }

  async function checkRole(tx,id,role){
    const staff=await read(tx.collection('club_staff_roles').doc(id));
    if(staff?.role!==role||staff.active!==true)throw Error('需要有效的打手或管理员权限');
    return staff;
  }

  function view(row,openid,admin){
    return {id:row._id,workerName:row.workerName,amount:row.amount,channel:row.channel,status:row.status,version:row.version,reviewNote:row.reviewNote||'',updatedAt:row.updatedAt,createdAt:row.createdAt,
      ...(admin?{profileId:row.workerOpenid,profileVersion:row.profileVersion,canPay:row.payer===openid}:{}),
      ...(row.status==='paid'?{receipt:row.receipt}:{})};
  }

  async function submit(openid,event){
    const {amount,channel,requestId}=event;
    if(!money(amount)||amount<1||!channels.includes(channel)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{10,64}$/.test(requestId))throw Error('提现金额、收款方式或请求编号无效');
    const id=key('withdraw',openid,requestId);
    return db.runTransaction(async tx=>{
      const staff=await checkRole(tx,openid,'worker');
      const ref=tx.collection(requests).doc(id);
      const old=await read(ref);
      if(old){
        if(old.amount!==amount||old.channel!==channel)throw Error('提现申请内容已变化，请重新填写');
        return view(old,openid,false);
      }
      const profile=await read(tx.collection('club_payout_profiles').doc(openid));
      if(profile?.status!=='approved'||!profile[channel+'File'])throw Error('提现需先通过对应收款资料审核');
      const walletRef=tx.collection(wallets).doc(openid);
      const wallet=await read(walletRef)||emptyWallet;
      if(amount>wallet.available)throw Error('提现金额超过可提现余额');
      const now=new Date().toISOString();
      const row={workerOpenid:openid,workerName:staff.name||'打手',amount,channel,status:'pending',version:1,profileVersion:profile.version,createdAt:now,updatedAt:now,history:[{at:now,action:'submit',actor:openid}]};
      await writeWallet(walletRef,{...wallet,available:wallet.available-amount,frozen:wallet.frozen+amount},now);
      await ref.set({data:row});
      return view({_id:id,...row},openid,false);
    });
  }

  async function review(openid,event){
    const {id,operation,expectedVersion}=event;
    const note=typeof event.note==='string'?event.note.trim():'';
    const transitions={approve:[['pending'],'approved'],reject:[['pending','approved'],'rejected'],claim:[['approved'],'paying'],release:[['paying'],'approved'],paid:[['paying'],'paid']};
    const transition=Object.prototype.hasOwnProperty.call(transitions,operation)?transitions[operation]:null;
    if(typeof id!=='string'||!/^withdraw_[a-f0-9]{32}$/.test(id)||!transition||!Number.isSafeInteger(expectedVersion)||note.length>200||(['reject','release'].includes(operation)&&note.length<5))throw Error('提现操作参数无效，请核对后重试');
    if(operation==='paid'&&(note.length<6||note.length>100||/[\u0000-\u001f\u007f]/.test(note)))throw Error('提现打款流水号需填写 6 至 100 字');
    return db.runTransaction(async tx=>{
      await checkRole(tx,openid,'admin');
      const ref=tx.collection(requests).doc(id);
      const row=await read(ref);
      if(!row)throw Error('提现申请不存在');
      if(row.status===transition[1]&&row.version===expectedVersion+1&&row.lastActor===openid&&row.lastOperation===operation&&row.lastNote===note)return view(row,openid,true);
      if(!transition[0].includes(row.status)||row.version!==expectedVersion)throw Error('提现状态已变化，请刷新');
      if(row.status==='paying'&&row.payer!==openid)throw Error('提现正在由其他管理员处理');
      if(operation==='claim'){
        const profile=await read(tx.collection('club_payout_profiles').doc(row.workerOpenid));
        if(profile?.version!==row.profileVersion||profile.status!=='approved'||!profile[row.channel+'File'])throw Error('提现收款资料已变化，请重新核对');
      }
      const now=new Date().toISOString();
      const patch={status:transition[1],version:row.version+1,updatedAt:now,lastActor:openid,lastOperation:operation,lastNote:note,history:[...(row.history||[]),{at:now,actor:openid,action:operation,note}]};
      if(operation==='approve'||operation==='reject')patch.reviewNote=note;
      if(operation==='claim')patch.payer=openid;
      if(operation==='release')patch.payer='';
      if(operation==='paid'||operation==='reject'){
        const walletRef=tx.collection(wallets).doc(row.workerOpenid);
        const wallet=await read(walletRef);
        if(!wallet||wallet.frozen<row.amount)throw Error('提现账单异常，请联系管理员');
        if(operation==='paid'){
          const receipt=tx.collection(requests).doc(key('receipt',row.channel,note));
          if(await read(receipt))throw Error('提现打款流水号已登记，请核对');
          await receipt.set({data:{withdrawalId:id,createdAt:now}});
          patch.receipt=note;
        }
        await writeWallet(walletRef,{...wallet,frozen:wallet.frozen-row.amount,
          available:wallet.available+(operation==='reject'?row.amount:0),paidOut:wallet.paidOut+(operation==='paid'?row.amount:0)},now);
      }
      await ref.update({data:patch});
      return view({...row,...patch},openid,true);
    });
  }

  async function handle(event,openid,role){
    const admin=role?.role==='admin'&&role.active===true;
    const worker=role?.role==='worker'&&role.active===true;
    if(event.action==='withdrawReview'){if(!admin)throw Error('需要管理权限');return review(openid,event);}
    if(event.action==='withdrawList'&&admin){
      if(!statuses.includes(event.status))throw Error('提现状态无效');
      return list(db.collection(requests).where({status:event.status}),event,row=>view(row,openid,true));
    }
    if(!worker)throw Error('需要打手权限');
    if(event.action==='workerWallet'){
      const [wallet,profile]=await Promise.all([
        read(db.collection(wallets).doc(openid)),read(db.collection('club_payout_profiles').doc(openid))
      ]);
      const {available,frozen,earned,paidOut}=wallet||emptyWallet;
      return {available,frozen,earned,paidOut,commissionPercent:percent,channels:profile?.status==='approved'?channels.filter(channel=>!!profile[channel+'File']):[]};
    }
    if(event.action==='workerSettlements')return list(db.collection(credits).where({workerOpenid:openid}),event,row=>({id:row._id,orderNo:row.orderNo,serviceName:row.serviceName,amounts:row.amounts,createdAt:row.createdAt}));
    if(event.action==='withdrawSubmit')return submit(openid,event);
    if(event.action==='withdrawList')return list(db.collection(requests).where({workerOpenid:openid}),event,row=>view(row,openid,false));
    throw Error('未知结算操作');
  }

  async function list(query,event,present){
    const page=event.page??0;
    if(!Number.isSafeInteger(page)||page<0||page>9999)throw Error('提现页码无效');
    const result=await query.orderBy('createdAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
    return {items:result.data.slice(0,20).map(present),hasMore:result.data.length>20};
  }

  return {estimate,credit,handle};
};
