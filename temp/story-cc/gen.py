import json
D='temp/story-cc/'
def title(t): return {"id":"title","kind":"text","text":t,"x":0,"y":0,"fontSize":60,"color":"$text.title","bold":True,"font":"serif","pin":{"corner":"tl","inset":3.9,"size":3.75}}
def card(i,x,y,w,h,role=None):
    return [{"id":i+"-card","kind":"shape","form":"rect","x":x,"y":y,"w":w,"h":h,"fill":"$surface.card","stroke":role or "$surface.cardStroke","strokeWidth":1.5,"radius":14},
            {"id":i+"-bar","kind":"shape","form":"rect","x":x,"y":y,"w":10,"h":h,"fill":role or "$surface.cardStroke","stroke":role or "$surface.cardStroke","strokeWidth":0.5,"radius":5}]
def tx(i,t,x,y,size=36,color="$text.ink",w=None,font="serif",bold=False):
    d={"id":i,"kind":"text","text":t,"x":x,"y":y,"fontSize":size,"color":color,"font":font}
    if w: d["w"]=w
    if bold: d["bold"]=True
    return d
def eye(i,t,x,y,role): return tx(i,t,x,y,20,role,None,"mono",True)
def bar(i,label,pct,y,role,value,x0=120):
    track=520; W=860
    return [tx(i+"-l",label,x0,y+2,30,"$text.ink",380,"serif"),
            {"id":i+"-t","kind":"shape","form":"rect","x":track,"y":y,"w":W,"h":40,"fill":"$surface.cardStroke","radius":8},
            {"id":i+"-f","kind":"shape","form":"rect","x":track,"y":y,"w":max(6,round(W*pct/100)),"h":40,"fill":role,"radius":8},
            tx(i+"-v",value,track+W+24,y+2,32,"$text.title",160,"serif",True)]
def grp(i,name,notes,props,foot=None):
    g={"id":i,"name":name,"notes":notes,"elements":[],"props":props}
    if foot: g["footnote"]=foot
    return g
def ids(*lists): return [p["id"] for l in lists for p in l]
def save(n,props,groups): json.dump({"props":[title(props[0])]+props[1],"groups":groups,"palette":"night"},open(D+n+'.json','w'),indent=1)
specs={}
# 1: 200 phone calls
a=card("a",80,210,700,300,"$role.people")+[eye("a-e","THE HISTORY",124,242,"$role.people"),tx("n200","200",124,280,150,"$text.title",None,"serif",True),tx("a-t","phone calls, December 2025 to June 2026",124,450,30)]
b=card("b",820,210,700,140,"$role.service")+[tx("b-n","37 customers",864,250,48,"$text.title",None,"serif",True)]
c=card("c",820,370,700,140,"$role.logic")+[tx("c-n","18 human agents",864,410,48,"$text.title",None,"serif",True)]
d=card("d",80,540,1440,130,"$role.record")+[eye("d-e","WHAT EACH CALL CARRIES",124,562,"$role.record"),tx("d-t","Queue wait, handle time, outcome, survey score, agent notes and the old contact-reason tag",124,604,30,"$text.ink",1340)]
e=card("e",80,690,1440,120,"$role.new")+[eye("e-e","MESSY ON PURPOSE",124,710,"$role.new"),tx("e-1","27 angry callers",124,748,34,"$text.ink",600),tx("e-2","15 calls where the agent broke the policy",700,748,34,"$text.ink",780)]
F="The history is synthetic: code decides every fact, an LLM only writes the words."
save("s1",("200 phone calls of history.",a+b+c+d+e),[
 grp("n","200 calls","We start with the history Acme already has: two hundred phone calls, from December 2025 to June 2026. This is the raw material we will study before we build anything.",ids(a),F),
 grp("who","Customers and agents","They come from thirty-seven customers and eighteen human agents, so the same people show up more than once, just like in a real call center.",ids(b,c),F),
 grp("meta","What each call carries","Each call is more than a conversation. It carries how long the customer waited, how long it took, how it ended, the survey score, the agent's notes, and a contact reason tag from the old system.",ids(d),F),
 grp("mess","Messy on purpose","And it is messy on purpose, like real history: twenty-seven angry callers, and fifteen calls where the agent broke the policy. We will need to handle both.",ids(e),F)])
# 2: why customers call
a=card("a",80,210,1440,150,"$role.context")+[eye("a-e","THE OLD TAG",124,236,"$role.context"),tx("a-t","Every call has a contact reason, set by the old keyword-based system.",124,282,36,"$text.ink",1340)]
b=bar("r","Tag was right",79,420,"$role.service","79%")+bar("w","Tag was wrong",21,490,"$role.record","21%")
c=card("c",80,580,1440,170,"$role.new")+[eye("c-e","WRONG FOR HONEST REASONS",124,606,"$role.new"),tx("c-t","A customer says \"return\" about a damaged item, and the keyword tags it as a return.",124,652,34,"$text.ink",1340)]
save("s2",("Why customers call.",a+b+c),[
 grp("t","The old tag","Before the chat assistant, every call got a contact reason from the old keyword system. That tag is what most charts of why customers call are built on.",ids(a)),
 grp("acc","How often it is right","When we spot-check the tags against the calls they label, the tag is right about seventy-nine percent of the time. That is a lot of calls where the reason is wrong.",ids(b),"The old tags are good enough for charts, not for a golden set."),
 grp("why","Why it is wrong","And it is wrong for honest reasons. A customer says the word return about a damaged item, so the keyword files it as a return, when the real problem is the damage.",ids(c),"The old tags are good enough for charts, not for a golden set.")])
# 3: how long
a=bar("m","Median",13.7/241.8*100,260,"$role.service","13.7 min")
b=bar("a","Mean",100,340,"$role.record","241.8 min")
c=card("c",80,470,1440,200,"$role.new")+[eye("c-e","WHY THEY DIFFER",124,496,"$role.new"),tx("c-t","A few callbacks take days, so the mean is swamped. The median is the honest number.",124,542,36,"$text.ink",1340)]
save("s3",("How long a call takes.",a+b+c),[
 grp("m","The median","Look at the time to resolution. The typical call, the median, takes thirteen point seven minutes to resolve. That is a number you can plan around.",ids(a)),
 grp("a","The mean","Now the mean: two hundred forty-one point eight minutes. That is not a typical call at all, it is a very long bar next to the median.",ids(b)),
 grp("w","Why they differ","The difference is a handful of callbacks that take days to close. They drag the mean up, so the median is the honest number. Read metrics critically.",ids(c))])
# 4: how calls end
a=bar("res","Marked resolved",73,260,"$role.service","73%")
b=bar("fc","Solved on first contact",62,340,"$role.new","62%")
c=bar("tr","Transferred",5,470,"$role.logic","10 calls")+bar("ab","Abandoned",4.5,540,"$role.record","9 calls")
save("s4",("How calls end.",a+b+c),[
 grp("r","Marked resolved","Seventy-three percent of calls are marked resolved. On its face, that sounds like most customers get what they need.",ids(a)),
 grp("f","Solved on first contact","But only sixty-two percent are solved on the first contact. The gap is repeat callers: the same problem comes back, and the call is marked resolved each time.",ids(b),"Resolved overstates success: repeat calls hide in the gap."),
 grp("o","Transferred and abandoned","Some calls never get resolved at all: ten were transferred to another department and nine were abandoned. That is nineteen of the two hundred calls we cannot count as wins.",ids(c),"Resolved overstates success: repeat calls hide in the gap.")])
# 5: survey
a=card("a",80,210,700,300,"$role.people")+[eye("a-e","AVERAGE SATISFACTION",124,242,"$role.people"),tx("a-n","3.99",124,290,150,"$text.title",None,"serif",True)]
b=card("b",820,210,700,300,"$role.record")+[eye("b-e","ANSWERED THE SURVEY",864,242,"$role.record"),tx("b-n","39%",864,290,150,"$text.title",None,"serif",True)]
c=card("c",80,550,1440,160,"$role.new")+[eye("c-e","BIASED",124,576,"$role.new"),tx("c-t","Unhappy callers answer more, so the score is not the whole picture.",124,620,36,"$text.ink",1340)]
save("s5",("Who answers the survey.",a+b+c),[
 grp("s","Satisfaction","Customer satisfaction averages three point nine nine. Keep that number in mind, it is part of the bar the chatbot has to clear.",ids(a)),
 grp("p","Who answers","But only thirty-nine percent of customers answer the survey at all. So this score comes from a minority.",ids(b)),
 grp("b","Why it is biased","And unhappy callers are more likely to answer, so the survey is biased. Treat the score as a signal, not the whole truth.",ids(c))])
# 6: bar to beat
x=[80,470,860,1250]; cards=[("COST","$6.34","per contact","$role.service"),("SPEED","13.7 min","median to resolution","$role.logic"),("FIRST CONTACT","62%","solved on the first call","$role.new"),("SATISFACTION","3.99","answered by only 39%","$role.people")]
a=[]
for k,(e_,n,s,r) in enumerate(cards): a+=card(f"k{k}",x[k],210,290,260,r)+[eye(f"k{k}-e",e_,x[k]+28,236,r),tx(f"k{k}-n",n,x[k]+28,290,54,"$text.title",250,"serif",True),tx(f"k{k}-s",s,x[k]+28,380,24,"$text.sub",240)]
b=[tx("ce-h","What an AI could take on",80,520,26,"$text.sub",None,"mono")]
W=1440; seg=[("ce1",73,"$role.service","73% resolve"),("ce2",20,"$role.logic","20% start"),("ce3",7,"$role.record","7%")]; cx=80
for i,p,r,lab in seg:
    w=round(W*p/100); b+=[{"id":i,"kind":"shape","form":"rect","x":cx,"y":560,"w":w,"h":70,"fill":r,"radius":8},tx(i+"-l",lab,cx+16,578,28,"$surface.bg",w-24,"serif",True)]; cx+=w
c=card("c",80,670,1440,150,"$role.new")+[eye("c-e","A CEILING, NOT A FORECAST",124,694,"$role.new"),tx("c-t","The AI breaks even at about 21% containment.",124,736,36,"$text.ink",1340)]
save("s6",("The bar to beat.",a+b+c),[
 grp("k","The baseline","This is the baseline the chatbot has to beat today: six dollars thirty-four a contact, thirteen point seven minutes to resolve, sixty-two percent solved on the first contact, and satisfaction of three point nine nine.",ids(*[ [p for p in a if p["id"].startswith(f"k{k}")] for k in range(4)])),
 grp("ce","The automation ceiling","How much of that could an AI take on? About seventy-three percent of calls it could resolve, twenty percent it could start and a person finish, and seven percent are for a person only.",ids(b)),
 grp("c","A ceiling, not a forecast","Remember, that is a ceiling, not a forecast. What we actually get is measured later. The AI breaks even at about twenty-one percent containment, and only evals can tell us if we reach it.",ids(c))])
# 7: notebook
a=card("a",80,210,1440,240,"$role.logic")+[eye("a-e","WHERE THE NUMBERS CAME FROM",124,236,"$role.logic"),tx("a-t","Notebook 01: the call center analysis",124,284,52,"$text.title",1340,"serif",True),tx("a-s","No model calls, about 10 seconds to run, saved with its results.",124,372,30,"$text.sub",1340)]
b=card("b",80,490,1440,200,"$role.new")+[eye("b-e","THE WALKTHROUGH",124,516,"$role.new"),tx("b-t","A separate recording walks through the code.",124,562,44,"$text.ink",1340)]
save("s7",("Over to the notebook.",a+b),[
 grp("n","The notebook","Every number you just saw came from notebook zero one, the call center analysis. It makes no model calls, runs in about ten seconds, and is saved with its results.",ids(a)),
 grp("w","The walkthrough","If you want to see how each number is computed, I walk through the code in a separate recording. It is not part of this presentation.",ids(b))])
