"""Local inbox for public job URLs. Preview never uses browser credentials."""
import http.client
import ipaddress
import json
import re
import socket
import ssl
import time
from urllib.parse import urlsplit, urljoin, quote, unquote

def clean(raw):
    raw=raw.strip()
    u=urlsplit(raw)
    host=(u.hostname or '').encode('idna').decode().lower().rstrip('.')
    if (len(raw)>4096 or u.scheme!='https' or u.port not in (None,443)
            or u.username is not None or re.search(r'[\s\\\x00-\x1f]',raw)
            or '.' not in host or not re.fullmatch(r'[a-z0-9.-]+',host)
            or host.endswith(('.local','.internal','.localhost','.lan','.home','.arpa'))
            or re.fullmatch(r'[\d.]+',host)):
        raise ValueError('请使用公开的 HTTPS 职位详情链接。')
    if re.search(r'(?:[?&#;]|^)[^=&?#]*(?:token|auth|session|cookie|securityid|signature|password|ticket|secret|api_key|[?&]code)=',unquote(raw),re.I) or re.search(r'[?&#]code=',unquote(raw),re.I):
        raise ValueError('链接包含登录或签名参数，请复制公开链接。')
    return u._replace(netloc=host,fragment=u.fragment if u.fragment.startswith('/') else '').geturl()

def download(raw):
    deadline=time.monotonic()+12
    for _ in range(4):
        url=clean(raw)
        u=urlsplit(url)
        addresses=socket.getaddrinfo(u.hostname,443,type=socket.SOCK_STREAM)
        ip=ipaddress.ip_address(addresses[0][4][0])
        if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local:
            raise ValueError('只读取公网招聘页面。')
        # Connect to the checked numeric address, keeping the original TLS hostname.
        conn=http.client.HTTPSConnection(u.hostname,timeout=5,context=ssl.create_default_context())
        conn._create_connection=lambda addr,timeout,*args:socket.create_connection((str(ip),443),timeout)
        try:
            target=quote((u.path or '/')+('?' +u.query if u.query else ''),safe="/%?&=:+,;@!$'()*~-")
            conn.request('GET',target,headers={'Accept':'text/html,application/xhtml+xml','User-Agent':'Jobflow/1.0'})
            res=conn.getresponse()
            if res.status in (301,302,303,307,308) and res.getheader('Location'):
                raw=urljoin(url,res.getheader('Location'))
                continue
            if res.status!=200 or res.headers.get_content_type() not in ('text/html','application/xhtml+xml'):
                break
            buf=bytearray()
            while len(buf)<=2500000 and time.monotonic()<deadline:
                part=res.read1(65536)
                if not part:
                    return bytes(buf),res.headers.get_content_charset()
                buf.extend(part)
            break
        finally:
            conn.close()
    raise ValueError('页面无法直接读取，请手动补充或先保存链接。')

def extract(body,encoding=None):
    from bs4 import BeautifulSoup
    soup=BeautifulSoup(body,'html.parser',from_encoding=encoding or ('utf-8' if isinstance(body,bytes) and b'charset=' not in body.lower() else None))
    if soup.select_one('.intern-detail-page .job_detail'):
        job=sxs_detail(soup)
        return {key:job[key] for key in ('title','company','jd')}
    def text(node):
        return '\n'.join(node.stripped_strings) if node else ''
    def postings(x):
        if isinstance(x,list):
            for v in x:yield from postings(v)
        if isinstance(x,dict):
            if x.get('@type')=='JobPosting':yield x
            for key in ('@graph','mainEntity','itemListElement','item'):
                if key in x:yield from postings(x[key])
    jobs=[]
    for script in soup.select('script[type="application/ld+json"]'):
        try:jobs.extend(postings(json.loads(script.string or '')))
        except (ValueError,TypeError):pass
    if len(jobs)>1:raise ValueError('页面包含多个岗位，请粘贴具体职位的详情链接。')
    job=jobs[0] if jobs else {}
    org=job.get('hiringOrganization') or {}
    company=org.get('name','') if isinstance(org,dict) else ''
    title=job.get('title') or text(soup.select_one('h1')) or text(soup.title)
    if not company:company=text(soup.select_one('[itemprop="hiringOrganization"],.company-name,.company_name'))
    if job.get('description'):
        jd=text(BeautifulSoup(str(job['description']),'html.parser'))
    else:
        for tag in soup.select('script,style,nav,footer,form,noscript,iframe,aside,[hidden]'):tag.decompose()
        jd=text(soup.select_one('[itemprop="description"],.job-sec-text,.job-detail,.job_detail,.job-description,.job_description,.job-desc,#jobDescription,.intern_detail'))
        if not jd:
            main=text(soup.select_one('article,main') or soup.body)
            start=re.search(r'岗位职责|职位描述|工作内容|职位详情|岗位描述|职位职责|Job Description|Responsibilities',main,re.I)
            if start:jd=re.split('相似职位|推荐职位|相关推荐|其他职位|Related Jobs',main[start.start():],1)[0]
    if not jd or len(jd)>14000:raise ValueError('未识别到单个岗位正文，请粘贴 JD 或先保存链接。')
    return dict(title=str(title)[:160],company=str(company)[:120],jd=jd.strip())

def action(db,d):
    try:
        op=d['op']
        if op=='linkPreview':return {'preview':extract(*download(d['url']))}
        if op=='linkSave':
            db.execute("INSERT OR IGNORE INTO job_inbox(url) VALUES(?)",(clean(d['url']),))
        if op=='linkDelete':
            db.execute("DELETE FROM job_inbox WHERE url=?",(d['url'],))
        return {'links':[r[0] for r in db.execute('SELECT url FROM job_inbox ORDER BY rowid DESC')]}
    except ValueError as e:
        return {'problem':str(e) if str(e).startswith(('请使用','链接包含','只读取','页面','未识别')) else '链接或页面格式无法识别。'}
    except Exception:
        return {'problem':'无法直接读取，可能需要登录或加载脚本。请手动填入 JD 或先保存链接。'}


def sxs_links(soup):
    found=[]
    for a in soup.select('a[href*="/intern/"]'):
        u=urlsplit(urljoin('https://www.shixiseng.com/',a['href']))
        if u.hostname in ('www.shixiseng.com','m.shixiseng.com','shixiseng.com') and re.fullmatch(r'/intern/inn_[a-z0-9]+/?',u.path):
            found.append('https://www.shixiseng.com'+u.path.rstrip('/'))
    return list(dict.fromkeys(found))

def sxs_detail(soup):
    def txt(sel):
        n=soup.select_one(sel)
        return n.get_text(' ',strip=True) if n else ''
    job=txt('.new_job_name')
    company=txt('.com-name')
    desc=soup.select_one('.job_detail')
    if not job or not company or not desc:raise ValueError('页面未显示完整岗位信息。')
    for br in desc.find_all('br'):br.replace_with('\n')
    body=desc.get_text().strip()
    deadline=re.search(r'截止日期\s*[:：]\s*(\d{4}-\d{2}-\d{2})',txt('.content_left'))
    deadline=deadline.group(1) if deadline else None
    day=re.search(r'([1-7])\s*天',txt('.job_week'))
    pay=re.fullmatch(r'(\d+)(?:[-–~](\d+))?\s*元?[/／]天',txt('.job_money'))
    details='\n'.join(filter(None,[txt('.job_msg'),txt('.job_good_list'),body,txt('.job_city').replace('收起地图',''),('截止日期：'+deadline if deadline else '')]))
    if re.search('[\ue000-\uf8ff]',job+company+details) or len(details)>14000:raise ValueError('页面含无法识别的文字，请手动填写。')
    return dict(title=job,company=company,city=txt('.job_position'),degree=txt('.job_academic') or '未知',
                jd=details,deadline=deadline,days=None,days_header=int(day[1]) if day else None,
                pay_min=int(pay[1]) if pay else None,pay_max=int(pay[2] or pay[1]) if pay else None,
                open=bool(deadline and '投个简历' in txt('.resume_apply') and not re.search('职位已下线|已停止招聘|已截止',txt('.job-box'))))

def sxs_search(city,keywords,today,stop,notify,limit=12):
    from bs4 import BeautifulSoup
    from urllib.parse import urlencode
    seen=set()
    for word in keywords:
        if stop():return
        queue=[]
        errors=0
        rows=[]
        for page in (1,2):
            if stop():return
            url='https://www.shixiseng.com/interns?'+urlencode(dict(keyword=word,city=city,page=page))
            try:
                links=sxs_links(BeautifulSoup(download(url)[0],'html.parser'))
            except Exception:
                errors+=1
                break
            fresh=[x for x in links if x not in seen and x not in queue]
            if not fresh:break
            queue.extend(fresh)
            if len(queue)>=limit:break
            time.sleep(1)
        queue=[(link,0) for link in queue]
        count=0
        while queue and count<limit:
            if stop():break
            url,depth=queue.pop(0)
            if url in seen:continue
            seen.add(url);count+=1
            time.sleep(1)
            try:
                soup=BeautifulSoup(download(url)[0],'html.parser')
                job=sxs_detail(soup)
                if not depth:
                    queue[:0]=[(link,1) for link in sxs_links(soup) if link not in seen][:3]
                if job['open'] and job['deadline']>=today and city in job['city']:
                    rows.append(dict(job,url=url,observed=today))
            except Exception:
                errors+=1
                if errors>=4:break
        notify(word,count,errors,rows)
