import json,sys
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from xml.sax.saxutils import escape

root=Path(__file__).resolve().parents[1]
chapters=json.loads((root/'data/from-api-to-agent.json').read_text())
out=Path(sys.argv[1]);out.parent.mkdir(parents=True,exist_ok=True)
fonts=Path('/usr/share/fonts/truetype')
for name,file in [('Editorial',fonts/'ebgaramond/EBGaramond12-Regular.ttf'),('Text',fonts/'lato/Lato-Regular.ttf'),('Label',fonts/'lato/Lato-Bold.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(file)))
W,H=612,792
ink=HexColor('#15242E'); cream=HexColor('#F7F5EF'); muted=HexColor('#496477'); pale=HexColor('#B9D7E8')
c=canvas.Canvas(str(out),pagesize=(W,H),pageCompression=1)
c.setTitle('From API to Agent');c.setAuthor('MCP Foundry')
def rect(x,y,w,h,col):
    c.setFillColor(col);c.rect(x,y,w,h,fill=1,stroke=0)
def text(x,y,value,font='Text',size=11,col=ink):
    c.setFillColor(col);c.setFont(font,size);c.drawString(x,y,value)
def line(x,y,x2,y2,col=muted):
    c.setStrokeColor(col);c.setLineWidth(.65);c.line(x,y,x2,y2)
def para(value,x,y,w,font='Text',size=12,leading=18,col=ink):
    p=Paragraph(escape(value),ParagraphStyle('p',fontName=font,fontSize=size,leading=leading,textColor=col,spaceAfter=0,splitLongWords=False))
    _,h=p.wrap(w,1000);p.drawOn(c,x,y-h);return y-h
def page(num,kicker):
    rect(0,0,W,H,cream);text(52,H-45,'MCP FOUNDRY', 'Label',9,muted)
    text(52,H-78,kicker.upper(),'Label',9,muted)
    line(52,48,W-52,48);text(52,30,'FROM API TO AGENT  /  DECEMBER 2026','Label',8,muted)
    c.setFont('Label',9);c.setFillColor(muted);c.drawRightString(W-52,30,str(num).zfill(2))
def link(x,y,label,url):
    text(x,y,label,'Label',11,muted);c.linkURL(url,(x,y-4,x+pdfmetrics.stringWidth(label,'Label',11),y+12),relative=0)
rect(0,0,W,H,ink);text(54,730,'MCP FOUNDRY','Label',14,pale);text(54,651,'ENGINEERING PUBLICATIONS  /  EDITION 01','Label',10,pale)
text(52,560,'From API','Editorial',78,cream);text(52,478,'to Agent.','Editorial',78,cream)
para('A practical guide to building software that people can use through AI clients.',56,438,410,'Text',17,24,cream)
for i in range(6):
    y=230-i*20; c.setStrokeColor(HexColor('#52748A'));c.setLineWidth(.8);p=c.beginPath();p.moveTo(165,y);p.lineTo(355,y+103);p.lineTo(546,y);p.lineTo(355,y-103);p.close();c.drawPath(p)
text(54,49,'DECEMBER 2026  /  PROFESSIONAL EDITION','Label',10,pale);c.showPage()
for part in range(2):
    page(part+2,'Contents / '+('Foundations' if part==0 else 'Implementation workbook'))
    para('Foundations.' if part==0 else 'Implementation workbook.',52,678,508,'Editorial',39,42)
    y=605
    for i,(k,t,*_) in enumerate(chapters[part*12:(part+1)*12],part*12+1):
        text(52,y,str(i).zfill(2),'Label',10,muted)
        para(t,85,y+11,442,'Editorial',17,19)
        c.setFillColor(muted);c.setFont('Label',9);c.drawRightString(560,y,str(i+3).zfill(2))
        line(52,y-15,560,y-15,HexColor('#CFD5D6'));y-=41
    text(52,85,'Examples are illustrative. This publication is not a certification.','Text',10,muted);c.showPage()
for i,(k,title,p1,p2,p3,outcome) in enumerate(chapters,1):
    page(i+3,f'{i:02d} / {k}')
    y=para(title,52,680,508,'Editorial',37,39)-26
    for p in (p1,p2,p3):y=para(p,52,y,508,'Text',12.1,18.4)-17
    boxh=82;assert y-boxh>65,(i,y)
    rect(52,y-boxh,508,boxh,HexColor('#E4EAEB'));text(65,y-19,'WHAT TO PRODUCE','Label',9,muted)
    bottom=para(outcome.removeprefix('Deliverable: '),65,y-30,482,'Text',11,15,ink)
    assert bottom>y-boxh+5,(i,bottom)
    c.showPage()
page(len(chapters)+4,'Practical next steps');y=para('Put the guide to work.',52,680,508,'Editorial',43,46)-30
for title,body,url in [('Assess your API','Use the existing readiness assessment to identify an appropriate integration path.','/readiness'),('Explore business workflows','Review examples of bounded tool contracts and acceptance cases.','/blueprints'),('Discuss an implementation','Review the existing commercial offers and their scope.','/solutions')]:
    text(52,y,title,'Editorial',24);y=para(body,52,y-14,508)-24;link(52,y,'Explore on MCP Foundry', 'https://mcp-foundry-web-production.up.railway.app'+url);y-=55
text(52,y,'Technical references','Editorial',24);y-=28
link(52,y,'Model Context Protocol documentation','https://modelcontextprotocol.io/');y-=24
link(52,y,'MCP Python SDK authorization','https://py.sdk.modelcontextprotocol.io/run/authorization/')
c.showPage();c.save()
