const api=require('../../lib/payout');
const orders=require('../../lib/orders');
const images=require('../../lib/evidence');
function normalizePhone(value){
  let phone=String(value??'').replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296)).replace(/[\s\u200B-\u200D\uFEFF-]/g,'');
  if(/^(?:\+86|0086)1\d{10}$/.test(phone))phone=phone.replace(/^(?:\+86|0086)/,'');
  return phone;
}
Page({
  data:{id:'',admin:false,loading:true,ready:false,busy:false,error:'',formError:'',record:null,realName:'',phone:'',consent:false,checked:false,reason:'',wechatLocal:'',alipayLocal:'',wechatMode:'keep',alipayMode:'keep'},
  onLoad(query){this.target=query.id||'';this.changes={};return this.refresh();},
  fill(record){this.changes={};this.requestId='';this.setData({record,id:record?.id||'',realName:record?.realName||'',phone:record?.phone||'',consent:false,checked:false,formError:'',reason:'',wechatLocal:'',alipayLocal:'',wechatMode:'keep',alipayMode:'keep'});},
  async refresh(){
    if(this.data.busy)return;this.setData({loading:true,ready:false,error:''});
    try{const identity=await orders.myStatus();if(!['admin','worker'].includes(identity.role))throw Error('仅已入驻打手和管理员可查看收款资料');
      const admin=identity.role==='admin';if(admin&&!this.target)throw Error('请从收款资料审核列表选择打手');
      this.setData({admin});this.fill(await api.get(this.target));this.setData({ready:true});
    }catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}
  },
  input(e){if(this.data.busy)return;const field=e.currentTarget.dataset.field;if(['realName','phone','reason'].includes(field)){this.requestId='';this.setData({[field]:e.detail.value,formError:''});}},
  onConsentChange(e){if(!this.data.busy)this.setData({consent:Array.isArray(e.detail.value)&&e.detail.value.includes('agree'),formError:''});},
  onReviewCheckChange(e){if(!this.data.busy)this.setData({checked:Array.isArray(e.detail.value)&&e.detail.value.includes('checked')});},
  invalid(message){this.setData({formError:message});wx.showToast({title:message,icon:'none'});},
  async choose(e){
    const channel=e.currentTarget.dataset.channel;if(this.data.admin||!this.data.ready||this.data.busy||!['wechat','alipay'].includes(channel))return;
    this.setData({busy:true});
    try{const files=await images.choose(1);if(!files.length)return;const base64=await images.base64(files[0]);this.changes[channel]={mode:'replace',base64};this.requestId='';this.setData({[channel+'Local']:files[0].tempFilePath,[channel+'Mode']:'replace'});}
    catch(e){if(!/cancel/i.test(e.errMsg||''))wx.showToast({title:e.message||'图片选择失败',icon:'none'});}
    finally{this.setData({busy:false});}
  },
  remove(e){const channel=e.currentTarget.dataset.channel;if(this.data.admin||this.data.busy||!['wechat','alipay'].includes(channel))return;this.changes[channel]={mode:'remove'};this.requestId='';this.setData({[channel+'Local']:'',[channel+'Mode']:'remove'});},
  async preview(e){
    if(this.data.busy||!this.data.ready)return;const channel=e.currentTarget.dataset.channel;if(!['wechat','alipay'].includes(channel))return;
    this.setData({busy:true});
    try{const url=this.data[channel+'Local']||(await api.image(this.data.id,channel,this.data.record?.version)).url;wx.previewImage({urls:[url],current:url});}
    catch(e){wx.showToast({title:e.message||'图片读取失败',icon:'none'});}finally{this.setData({busy:false});}
  },
  async submit(e){
    if(this.data.busy||!this.data.ready||this.data.admin)return;
    // Use the native form snapshot, including checkbox values, instead of relying
    // on the timing of the last input/change event. Missing consent never defaults to true.
    const form=e?.detail?.value,hasForm=!!form&&typeof form==='object'&&!Array.isArray(form);
    const realName=String((hasForm?form.realName:this.data.realName)??'').trim(),phone=normalizePhone(hasForm?form.phone:this.data.phone);
    const consent=hasForm?Array.isArray(form.consent)&&form.consent.includes('agree'):this.data.consent===true;
    if(realName!==this.data.realName||phone!==this.data.phone)this.requestId='';
    this.setData({realName,phone,consent,formError:''});
    if(!realName){this.invalid('请填写本人真实姓名');return;}
    if(realName.length<2||realName.length>40||/[\d<>\r\n]/.test(realName)){this.invalid('姓名需为 2—40 字，不能含数字或换行');return;}
    if(!phone){this.invalid('请填写本人手机号');return;}
    if(!/^1\d{10}$/.test(phone)){this.invalid('手机号需为 11 位大陆手机号，请检查号码');return;}
    if(!consent){this.invalid('请勾选下方本人收款资料确认');return;}
    const input={realName,phone,consent:true,wechat:this.changes.wechat||{mode:'keep'},alipay:this.changes.alipay||{mode:'keep'}};
    if(!['wechat','alipay'].some(c=>input[c].mode==='replace'||input[c].mode==='keep'&&this.data.record?.[c==='wechat'?'hasWechat':'hasAlipay'])){this.invalid('请至少上传一种收款码');return;}
    this.setData({busy:true});
    try{this.requestId=this.requestId||'payout_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);this.fill(await api.submit(input,this.data.record?.version||0,this.requestId));wx.showToast({title:'已提交人工审核',icon:'success'});}
    catch(e){wx.showToast({title:e.message||'提交结果未确认，请刷新查看',icon:'none'});if(/已变化/.test(e.message))this.setData({ready:false,error:e.message});}
    finally{this.setData({busy:false});}
  },
  async review(e){
    const decision=e.currentTarget.dataset.decision;
    if(this.data.busy||!this.data.ready||!this.data.admin||this.data.record?.status!=='pending'||!['approved','rejected'].includes(decision))return;
    if(this.data.reason.trim().length<5||decision==='approved'&&!this.data.checked){wx.showToast({title:'请填写审核说明；通过前须勾选核对确认',icon:'none'});return;}
    this.setData({busy:true});
    try{this.fill(await api.review(this.data.id,decision,this.data.reason.trim(),this.data.record.version,this.data.checked));wx.showToast({title:'审核结果已保存',icon:'success'});}
    catch(e){this.setData({error:e.message,ready:false});}finally{this.setData({busy:false});}
  }
});
