import json,sys,urllib.request,os
sys.path.insert(0,"/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request,read_json_response
def docode(prompt,model="gpt-6.3-astra"):
 data={"model":model,"messages":[{"role":"user","content":prompt}],"max_tokens":2500}
 req=urllib.request.Request("https://docode.cc/v1/chat/completions",data=json.dumps(data).encode(),headers={"Content-Type":"application/json"},method="POST")
 add_surrogate_to_request(req,"custom.docode",allowed_hosts=["docode.cc"])
 with urllib.request.urlopen(req,timeout=120) as r:
  j=read_json_response(r); return j["choices"][0]["message"]["content"],j.get("usage")
p="Canvas塔防《衙门小吏》竖屏480x720已有SVG角色/12波/福袋锦囊。用户嫌画面打击感不理想。给可直接落地的参数清单：命中停顿hitstop、击退、伤害数字、暴击、粒子、震屏、敌人走路挤压拉伸/影子、攻击弧线、死亡动画、UI层级配色。只给具体数值和实现要点，800字内。"
try:
 c,u=docode(p); open(os.path.expanduser("~/workspace/your_files/yamen-game/design/juice-6.3.md"),"w").write(c); print("docode",u,c[:1200])
except Exception as e: print("docode ERR",e)
