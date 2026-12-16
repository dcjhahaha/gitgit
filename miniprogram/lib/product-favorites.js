const key='club.productFavorites';

function getIds(){
  const stored=wx.getStorageSync(key);
  return Array.isArray(stored)?stored.filter(id=>typeof id==='string'&&id):[];
}

function has(id){return getIds().includes(id);}

function toggle(id){
  const ids=getIds();
  const saved=!ids.includes(id);
  wx.setStorageSync(key,saved?[id,...ids]:ids.filter(item=>item!==id));
  return saved;
}

module.exports={getIds,has,toggle};
