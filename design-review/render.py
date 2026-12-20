from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import math
ROOT=Path(__file__).resolve().parent
OUT=ROOT
W,H=1440,900
N='#00275D'; G='#00AA3C'; A='#C89B3C'; WHITE='#FFFFFF'; INK='#142C48'; MUT='#566B80'; LINE='#DCE5EE'; BG='#F3F6FA'
FONTS=Path('C:/Windows/Fonts')
def font(size,b=False):
 return ImageFont.truetype(str(FONTS/('segoeuib.ttf' if b else 'segoeui.ttf')),size)
def text(x,y,s,size=16,color=INK,b=False):
 d.text((x,y),s,font=font(size,b),fill=color,stroke_width=0)
def box(x,y,w,h,c,r=0,outline=None):
 d.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=c,outline=outline,width=1)
def line(x,y,X,Y,c=LINE,w=1): d.line((x,y,X,Y),fill=c,width=w)
def pill(x,y,s,fill='#E6F5EA',fg='#146537'):
 w=int(d.textlength(s,font=font(13,True)))+24
 box(x,y,w,27,fill,13); text(x+12,y+4,s,13,fg,True)
 return w
def button(x,y,s,primary=True):
 w=int(d.textlength(s,font=font(16,True)))+42
 box(x,y,w,43,G if primary else WHITE,9,None if primary else LINE)
 text(x+20,y+9,s,16,'#082F1A' if primary else N,True)
 return w
def start(bg=WHITE):
 global im,d
 im=Image.new('RGB',(W,H),bg); d=ImageDraw.Draw(im)
def save(name): im.save(OUT/(name+'.png'),optimize=True)
def logo(x,y,w=176):
 src=Image.open(ROOT.parent/'public'/'abbacomms.jpeg').convert('RGB')
 src.thumbnail((w,70),Image.Resampling.LANCZOS)
 im.paste(src,(x,y))
def header():
 box(0,0,W,76,WHITE); line(0,75,W,75); logo(35,12,165)
 line(222,20,222,55); text(237,19,'Scholarly',14,N,True); text(237,37,'Portal',14,N,True)
 for x,s in [(610,'Home'),(690,'AICIC Conference'),(849,'AJIC Journal')]: text(x,27,s,16,N,True)
 button(1213,17,'Sign in',False)
def icon(x,y,kind,c='#B8CBE1'):
 if kind==0:
  d.polygon([(x,y+8),(x+9,y),(x+18,y+8)],outline=c); d.rectangle((x+3,y+8,x+15,y+18),outline=c,width=2)
 elif kind==1:
  d.rounded_rectangle((x+2,y,x+16,y+18),3,outline=c,width=2); line(x+5,y+6,x+13,y+6,c,2);line(x+5,y+11,x+13,y+11,c,2)
 elif kind==2:
  d.ellipse((x+4,y,x+14,y+10),outline=c,width=2);d.arc((x,y+9,x+18,y+23),180,360,fill=c,width=2)
 else:
  d.ellipse((x+1,y+1,x+17,y+17),outline=c,width=2);line(x+5,y+9,x+13,y+9,c,2)
def hero_art(x,y,w,h):
 box(x,y,w,h,'#123C70',24)
 # elegant circular orbit and study desk illustration
 for rad in [112,146,180]:
  d.arc((x+w*.55-rad,y+h*.45-rad,x+w*.55+rad,y+h*.45+rad),195,340,fill='#265286',width=2)
 box(x+32,y+37,119,74,'#205181',9)
 for i,hh in enumerate([16,29,23,42]):
  box(x+47+i*21,y+92-hh,12,hh,['#4BD17F','#8BC8B7','#C89B3C','#70B9A8'][i],3)
 # people in elegant editorial flat illustration
 def person(cx,cy,skin,shirt,hair,flip=False):
  d.ellipse((cx-39,cy-62,cx+38,cy+14),fill=hair)
  d.polygon([(cx-28,cy-14),(cx-42,cy+10),(cx-36,cy+42),(cx+35,cy+41),(cx+37,cy-13)],fill=hair)
  d.rounded_rectangle((cx-12,cy-1,cx+12,cy+28),8,fill=skin)
  d.ellipse((cx-27,cy-48,cx+27,cy+4),fill=skin)
  d.pieslice((cx-33,cy-57,cx+34,cy-13),180,355,fill=hair)
  d.arc((cx-12,cy-23,cx+4,cy-14),0,160,fill='#633A30',width=2)
  d.polygon([(cx-54,cy+38),(cx-29,cy+17),(cx-13,cy+13),(cx,cy+28),(cx+14,cy+13),(cx+38,cy+23),(cx+58,cy+45),(cx+67,cy+110),(cx-65,cy+110)],fill=shirt)
  d.polygon([(cx-13,cy+13),(cx,cy+28),(cx+14,cy+13),(cx+7,cy+42),(cx-7,cy+42)],fill='#E7E8DF')
 person(x+int(w*.29),y+int(h*.47),'#AD6847','#00AA3C','#192B3D')
 person(x+int(w*.73),y+int(h*.44),'#995C3D','#C89B3C','#1A293B')
 d.polygon([(x+37,y+h-75),(x+w-27,y+h-75),(x+w-12,y+h-41),(x+22,y+h-41)],fill='#ABC8C9')
 d.polygon([(x+88,y+h-70),(x+167,y+h-74),(x+201,y+h-58),(x+119,y+h-53)],fill='#F7F8ED')
 for i in range(3): line(x+114,y+h-65+i*4,x+162,y+h-68+i*4,'#93ADB6',1)
 box(x+236,y+43,60,38,'#E7F0E8',10)
 for i in range(3): d.ellipse((x+248+i*14,y+58,x+254+i*14,y+64),fill=[G,A,N][i])
def landing():
 start();header()
 box(0,76,W,400,N)
 text(60,123,'ABBACOMMS SCHOLARLY COMMUNITY',13,'#B9D8ED',True)
 box(60,151,47,3,A)
 text(58,173,'Share your research',48,WHITE,True)
 text(58,228,'with the world.',48,WHITE,True)
 text(60,301,'Explore conference and journal pathways for your',20,'#DBE9F5')
 text(60,328,'manuscript, with one place to follow its progress.',20,'#DBE9F5')
 button(60,379,'Explore pathways  →')
 hero_art(758,98,618,350)
 text(60,504,'SUBMISSION PATHWAYS',13,'#2A7242',True)
 text(60,526,'Where would you like to submit?',34,N,True)
 text(60,571,'Choose the programme that matches your work. Each has its own guidelines and review process.',17,MUT)
 for x,title,tag,desc,mark in [(60,'AICIC Conference','CONFERENCE','Conference papers, track reviews and final proceedings files.','AICIC 2027'),(730,'AJIC Journal','JOURNAL','Journal manuscripts, editorial assessment and revisions.','AJIC')]:
  box(x,616,650,219,WHITE,16,LINE)
  pill(x+22,635,tag, '#E7F5EA' if mark!='AJIC' else '#F8EFD9','#146537' if mark!='AJIC' else '#715216')
  text(x+22,672,mark,15,MUT,True);text(x+22,693,title,25,N,True)
  text(x+22,731,desc,16,MUT);button(x+22,777,'Explore pathway  →',False)
 save('01-public-landing')
def shell(active,title,subtitle,role):
 start(BG);box(0,0,258,H,N)
 box(17,17,224,60,WHITE,9);logo(31,24,166)
 text(23,96,'SCHOLARLY PORTAL',12,'#B8CBE1',True)
 line(18,125,240,125,'#315482')
 names=['Overview','Submissions','Assignments','Decisions','Reports','Settings']
 for i,name in enumerate(names):
  yy=153+i*54
  if name==active:box(12,yy-7,234,43,'#16457C',9);box(12,yy-7,4,43,G,2)
  icon(27,yy+4,i%4,WHITE if name==active else '#B8CBE1')
  text(58,yy,name,17,WHITE if name==active else '#C3D2E3',name==active)
 line(18,785,240,785,'#315482');d.ellipse((24,806,66,848),fill='#D3A84B')
 text(34,814,'SA',15,N,True);text(78,807,'Sam Adeyemi',16,WHITE,True);text(78,830,role,13,'#C3D2E3')
 box(258,0,1182,66,WHITE);line(258,65,1440,65)
 text(287,20,'Workspace  /  '+role,17,MUT)
 pill(1261,19,'AICIC / AJIC','#E8EFF7',N)
 text(292,92,'WORKSPACE',12,'#287043',True);text(290,112,title,36,N,True);text(292,163,subtitle,17,MUT)
def metric(x,y,label,value,caption):
 box(x,y,344,111,WHITE,13,LINE);text(x+18,y+13,label,15,MUT,True);text(x+18,y+34,value,28,N,True);text(x+18,y+74,caption,13,MUT)
def panel(x,y,w,h,title,sub=''):
 box(x,y,w,h,WHITE,14,LINE);text(x+22,y+17,title,22,N,True)
 if sub:text(x+22,y+50,sub,15,MUT)
def author():
 shell('Overview','My submissions','Track your conference papers and journal manuscripts.','Author')
 button(1213,106,'+ New submission')
 for x,l,v,c in [(292,'Total submissions','3','Across both programmes'),(652,'In review','1','Awaiting reviewer reports'),(1012,'Action required','1','Revision requested')]:metric(x,206,l,v,c)
 panel(292,337,1064,335,'Recent submissions','Your latest activity, grouped by programme.')
 for x,t in [(314,'MANUSCRIPT'),(785,'PROGRAMME'),(1000,'STATUS'),(1202,'UPDATED')]:text(x,410,t,12,MUT,True)
 for i,(t,ref,pr,status,dt) in enumerate([('Digital Inclusion in Rural Communities','AICIC27-0042','AICIC 2027','In review','12 Jun'),('Communication and Public Trust','AJIC-0108','AJIC','Revision requested','10 Jun'),('Innovation for Sustainable Cities','AICIC27-0021','AICIC 2027','Accepted','08 Jun')]):
  yy=444+i*65;line(313,yy-8,1334,yy-8);text(314,yy,t,17,N,True);text(314,yy+24,ref,13,MUT);text(785,yy+8,pr,16,INK);pill(1000,yy+6,status,'#F8EFD9' if i==1 else '#E6F5EA','#715216' if i==1 else '#146537');text(1202,yy+8,dt,15,MUT)
 panel(292,694,1064,135,'Next action')
 text(314,744,'A revision is due for Communication and Public Trust.',17,INK);button(1101,741,'View decision',False)
 save('02-author-dashboard')
def reviewer():
 shell('Assignments','Review assignments','Manage your invitations, deadlines and submitted reviews.','Reviewer')
 for x,l,v,c in [(292,'Invitations','1','Awaiting your response'),(652,'In progress','2','Reviews in progress'),(1012,'Completed','4','Reports submitted')]:metric(x,206,l,v,c)
 panel(292,337,1064,198,'Assignment invitation','AICIC 2027  ·  AICIC27-0042  ·  Due 18 Jun, 17:00 WAT')
 text(314,415,'Digital Inclusion in Rural Communities',22,N,True)
 pill(314,454,'Awaiting response','#F8EFD9','#715216');button(1066,456,'Review invitation')
 panel(292,558,650,270,'Structured review','Complete after accepting an assignment.')
 for i,s in enumerate(['Originality and relevance','Methodology','Clarity and contribution']):
  yy=637+i*49;text(315,yy,s,16,INK,True)
  for j in range(5):
   box(685+j*43,yy-3,34,31,'#F2F6FA',6,LINE);text(697+j*43,yy+1,str(j+1),14,N)
 panel(961,558,395,270,'Review guidance')
 for i,s in enumerate(['Declare any conflict first.','Keep author comments constructive.','Add confidential notes for the Chair.','Submit your recommendation.']):text(983,612+i*39,'•  '+s,15,MUT)
 save('03-reviewer-workspace')
def chair():
 shell('Submissions','Editorial workspace','Review progress and recommendations across your assigned programme.','Chair / Editor')
 for x,l,v,c in [(292,'Submissions','12','Assigned to this workspace'),(652,'Reviews pending','5','Across active assignments'),(1012,'Ready for decision','3','Awaiting consideration')]:metric(x,206,l,v,c)
 panel(292,337,1064,194,'AICIC 2027 · Track Chair','Digital Inclusion  ·  2 of 2 reviews received')
 text(315,418,'Digital Inclusion in Rural Communities',21,N,True);pill(315,462,'Recommendation due','#F8EFD9','#715216');button(1095,456,'View reviews',False)
 panel(292,552,1064,194,'AJIC · Editorial assignment','Research article  ·  AJIC-0108')
 text(315,634,'Communication and Public Trust',21,N,True);pill(315,678,'Revision received');button(1105,672,'Open record',False)
 text(294,785,'Each programme retains its own decision process and editorial authority.',16,MUT)
 save('04-chair-editor-workspace')
def admin():
 shell('Reports','Platform administration','Manage programme settings and monitor activity.','Administrator')
 for x,l,v,c in [(292,'Programmes','2','AICIC and AJIC'),(652,'Active submissions','38','Across both programmes'),(1012,'Open reviews','16','Across assignments')]:metric(x,206,l,v,c)
 panel(292,337,665,478,'Programme management','Choose a programme to view its settings.')
 for i,(t,s) in enumerate([('AICIC 2027','Conference tracks and deadlines'),('AJIC','Journal issues and editorial settings')]):
  yy=415+i*102;box(315,yy,618,84,'#F5F8FB',9,LINE);text(331,yy+12,t,19,N,True);text(331,yy+42,s,15,MUT)
 button(315,650,'Manage programme settings',False)
 panel(975,337,381,478,'Operations')
 for i,s in enumerate(['Users and roles','Reviewer assignments','Notification templates','Submission reports','Administrative records']):
  yy=399+i*68;line(994,yy+47,1335,yy+47);text(995,yy+8,s,17,N,True);text(1310,yy+8,'→',17,MUT)
 save('05-administration')
landing();author();reviewer();chair();admin()
