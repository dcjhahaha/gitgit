const api=require('../../lib/worker-profile');
const images=require('../../lib/evidence');
Page({
  data:{loading:true,busy:false,ready:false,error:'',name:'',avatarUrl:'',hasAvatar:false,avatarMode:'keep',avatarLocal:'',version:0,progress:'',avatarUnavailable:false},
  onLoad(){return this.refresh();},
  fill(p){this.avatarBase64='';this.requestId='';this.setData({name:p.name,avatarUrl:p.avatarUrl||'',hasAvatar:p.hasAvatar,version:p.version,avatarMode:'keep',avatarLocal:'',avatarUnavailable:p.avatarUnavailable===true});},
  async refresh(){if(this.data.busy)return;this.setData({loading:true,ready:false,error:''});try{this.fill(await api.get());this.setData({ready:true});}catch(e){this.setData({error:e.message||'资料加载失败'});}finally{this.setData({loading:false});}},
  input(e){if(this.data.busy)return;this.requestId='';this.setData({name:e.detail.value});},
  async choose(){
    if(!this.data.ready||this.data.busy)return;this.setData({busy:true,progress:'正在处理头像…'});
    try{const files=await images.choose(1);if(!files.length)return;const prepared=await images.prepare(files[0],{avatar:true});this.avatarBase64=prepared.base64;this.requestId='';this.setData({avatarMode:'replace',avatarLocal:prepared.tempFilePath});}
    catch(e){if(!/cancel/i.test(e.errMsg||''))wx.showToast({title:e.message||'头像选择失败',icon:'none'});}finally{this.setData({busy:false,progress:''});}
  },
  remove(){if(this.data.busy||!this.data.ready)return;this.avatarBase64='';this.requestId='';this.setData({avatarMode:'remove',avatarLocal:''});},
  imageError(){this.setData({avatarUrl:'',avatarUnavailable:true});},
  async save(){
    if(!this.data.ready||this.data.busy)return;const name=this.data.name.trim();
    if(!name||name.length>24||/[\r\n\t<>]/.test(name)){wx.showToast({title:'昵称请填写 1 至 24 字',icon:'none'});return;}
    this.setData({busy:true,error:'',progress:'正在保存资料…'});
    try{this.requestId=this.requestId||'profile_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
      const input={name,avatarMode:this.data.avatarMode,...(this.data.avatarMode==='replace'?{avatarBase64:this.avatarBase64}:{})};
      this.fill(await api.save(input,this.data.version,this.requestId,()=>this.setData({progress:'网络波动，正在确认保存结果…'})));wx.showToast({title:'资料已更新',icon:'success'});
    }catch(e){this.setData({error:e.message||e.errMsg||'保存结果未确认，请重试',ready:!/已变化|权限/.test(e.message||'')});}
    finally{this.setData({busy:false,progress:''});}
  }
});
