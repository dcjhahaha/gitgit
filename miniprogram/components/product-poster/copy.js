// Reference copy applies only while the matching product uses its original shop/tag subtitle.
const referenceLines = {
  'SY电竞': {
    'sy-africa-heart/0.01给你随机得吃 · 非洲之心单': ['随机抽取服务项目', '按抽取结果组队'],
    'sy-newcomer/新人体验单': ['绝密保底500W–1500W', '开双红卡 · 航天为600万'],
    'sy-secret-guarantee/绝密保底单': ['绝密保底700W–1500W', '双红卡＋金卡'],
    'sy-guarantee-1000/绝密保底1000W': ['绝密保底1000W', '开双红卡＋金卡'],
    'sy-single-400/单局保底400万': ['单局保底400万', '包红卡'],
    'sy-confidential-388/机密保底388W-1500W': ['机密保底', '388W–1500W']
  },
  '死爷电竞': {
    'siye-guarantee-400/死爷电竞黑奴保底400万': ['保底400万', '打手选图'],
    'siye-guarantee-600/死爷电竞黑奴保底600万': ['保底600万', '打手选图'],
    'siye-space-clear/死爷黑奴航天清图单': ['航天 · 基础保底600万', '不清图不计入保底'],
    'siye-assault/死爷猛攻单': ['单局9杀起步', '未撤离不计入'],
    'siye-prison-clear/死爷黑奴监狱清图单': ['监狱 · 基础保底600W', '不清图不计入保底'],
    'siye-space-safes/航天单局必摸8个保险': ['航天单局', '摸8个保险']
  }
};

function posterCopy(product = {}) {
  const tags = Array.isArray(product.tags) ? product.tags : String(product.tags || '').split(/[、,，]/).map(tag => tag.trim());
  const shop = tags.find(tag => ['SY电竞', '死爷电竞', '和平地铁'].includes(tag));
  const group = tags.find(tag => tag && tag !== shop);
  const title = String(product.name || '商品名称').trim();
  const subtitle = String(product.subtitle || '').trim();
  const spec = referenceLines[shop]?.[product.id + '/' + title];
  const useReference = Array.isArray(spec) && group && subtitle === shop + ' · ' + group;
  const summary = subtitle || group || (product.pricing === 'hour' ? '按小时预约' : '按单预约');
  const lines = useReference ? spec : summary.split('｜').map(line => line.trim()).filter(Boolean).slice(0, 2);
  const siye = shop === '死爷电竞';
  return {shop: shop || '三角洲俱乐部', title, lines, siye};
}

module.exports = {posterCopy};
