# Makes 02-target open with the existing system already on screen (Group 0), so the slide can morph in from 01-today.
import json,subprocess
D="samples/project/08-EDD-Acme-Home/01-ppt1"
f=f"{D}/02-target.json"; m=json.load(open(f))
if m["groups"] and m["groups"][0]["name"]=="Today's system":
    g=m["groups"].pop(0)
    m["base"]=sorted(set(m.get("base",[]))|set(g["elements"]))
    json.dump(m,open(f,"w"),indent=2)
s=open("temp/ppt1/captions.py").read()
if "The existing system stays as it is, shown in grey.\"," in s:
    s=s.replace('"The existing system stays as it is, shown in grey.",','',1)
    open("temp/ppt1/captions.py","w").write(s)
subprocess.run(["node","skills/tools/dp.mjs","set-transition",D,"02-target","--effect","morph","--seconds","1.2"],check=True)
