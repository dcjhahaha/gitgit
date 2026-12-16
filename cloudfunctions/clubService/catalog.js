// One-time import seeds; live product data and prices are stored in club_products.
module.exports={
  "services": [
    {
      "id": "wen-hour",
      "code": "01",
      "category": "文官 · 包时娱乐",
      "name": "文官 · 娱乐陪玩",
      "subtitle": "语音沟通、轻松组队，按小时预约。",
      "price": 3900,
      "unit": "小时",
      "pricing": "hour",
      "tags": [
        "包时娱乐",
        "新手友好"
      ],
      "description": "提供正常游戏中的陪伴、沟通与小队配合。不承诺胜率、撤离或游戏收益。"
    },
    {
      "id": "wen-coach",
      "code": "02",
      "category": "文官 · 包时娱乐",
      "name": "文官 · 技术教学",
      "subtitle": "路线思路与交火复盘，按小时预约。",
      "price": 6900,
      "unit": "小时",
      "pricing": "hour",
      "tags": [
        "路线教学",
        "打法复盘"
      ],
      "description": "根据玩家基础讲解地图、装备与配合思路。服务内容由客服提前确认。"
    },
    {
      "id": "wu-base",
      "code": "03",
      "category": "武官 · 保底护航",
      "name": "武官 · 护航目标单",
      "subtitle": "先约定目标和验收方式，再组队出发。",
      "price": 9900,
      "unit": "单",
      "pricing": "package",
      "tags": [
        "目标单",
        "客服确认"
      ],
      "description": "示例套餐价格。上线前须确定地图、目标、完成标准及无法完成时的售后规则；不接账号代登。"
    }
  ],
  "platforms": [
    "PC 端",
    "移动端"
  ],
  "slots": [
    "10:00–12:00",
    "12:00–14:00",
    "14:00–16:00",
    "16:00–18:00",
    "18:00–20:00",
    "20:00–22:00",
    "22:00–24:00"
  ]
};
