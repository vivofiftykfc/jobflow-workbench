import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import workbench as w


class WorkbenchTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, {"JOBFLOW_HOME":tmp.name})
        env.start()
        self.addCleanup(env.stop)
        self.db = w.connect()
        self.addCleanup(self.db.close)
        self.row = dict(company="Example", title="Demo", city="", url="https://example.invalid/jobs/1",
                        jd="负责检查虚构样本并整理统计结果。要求能维护公开数据。")

    def test_skill_corrections(self):
        def fit(jd):
            row = dict(self.row, id='sample', jd=jd)
            return w.portfolio.report(self.db, [row])['fits']['sample']

        def rate(level):
            w.portfolio.action(self.db, dict(op='studyLevels', values={'Git':level}))

        rate(2)
        basic = fit('要求会使用 Git 进行版本管理。')
        self.assertEqual(basic['covered'], 1)
        self.assertEqual(basic['self_ok'], ['Git'])
        self.assertFalse(basic['hit'])
        self.assertEqual(basic['readiness']['label'], '较大')
        advanced = fit('熟练使用 Git 解决冲突。')
        self.assertEqual(advanced['covered'], 0)
        self.assertEqual(advanced['self_gap'], ['Git'])
        rate(0)
        self.assertEqual(fit('会使用 Git。')['self_gap'], ['Git'])
        rate(None)
        self.assertFalse(fit('会使用 Git。')['self_gap'])

    def test_job_link_preview_and_inbox(self):
        import job_links
        def call(op,url):
            return w.change(self.db,dict(action='portfolio',op='link'+op,url=url))
        url='https://example.invalid/jobs/sample'
        for _ in range(2):
            self.assertEqual(call('Save',url)['links'],[url])
        self.assertFalse(call('Delete',url)['links'])
        for bad in ('http://example.invalid','https://127.0.0.1/',url+'?session=sample'):
            self.assertIn('problem',call('Save',bad))
        markup='<script type="application/ld+json">{"@type":"JobPosting","title":"Sample","hiringOrganization":{"name":"Example"},"description":"<p>Test</p>"}</script>'
        with patch.object(job_links,'download',return_value=(markup,None)):
            self.assertEqual(call('Preview',url)['preview'],dict(title='Sample',company='Example',jd='Test'))
        with self.assertRaises(ValueError):
            job_links.extract(markup*2)

    def test_search_settings_and_fresh_priority(self):
        import job_links
        cfg=dict(city='示例市',keywords=['测试','测试','开发'],start=3,pages=2,limit=1,personal=True,fresh=True)
        options=w.change(self.db,dict(action='sxsSave',settings=cfg))
        self.assertEqual(options['settings']['keywords'],['测试','开发'])
        self.assertEqual(w.change(self.db,dict(action='sxsOptions'))['settings']['start'],3)
        self.assertIn('problem',w.change(self.db,dict(action='sxsSave',settings=dict(cfg,limit=0))))
        host='https://www.shixiseng.com/intern/inn_'
        visits=[]
        page='<div class="new_job_name">Sample</div><a class="com-name">Example</a><div class="job_detail">Text</div><span class="job_position">示例市</span><div class="content_left">截止日期：2099-01-01</div><div class="resume_apply">投个简历</div>'
        def get(url):
            visits.append(url)
            if '/interns?' in url:
                return ('<a href="/intern/inn_old">Old</a>' if 'page=3' in url else '<a href="/intern/inn_new">New</a>'),None
            return page,None
        results=[]
        with patch.object(job_links,'download',side_effect=get),patch.object(job_links.time,'sleep'):
            job_links.sxs_search('示例市',['测试'],'2098-01-01',lambda:False,lambda w,n,e,r:results.append((w,n,len(r))),
                start=3,pages=2,limit=1,known=[host+'old'],recommended=[host+'rec'])
        self.assertEqual(results,[(job_links.FEED,1,1),('测试',1,1)])
        self.assertEqual(visits[0],host+'rec')
        self.assertIn('page=3',visits[1])
        self.assertIn('page=4',visits[2])
        self.assertEqual(visits[3:],[host+'new'])

    def test_synced_company_excluded(self):
        import local_tools
        k=w.upsert(self.db,self.row)
        other=w.upsert(self.db,dict(self.row,company='Second',url='https://example.invalid/job/2'))
        local_tools.save(self.db,[('inn_sample','Example','Different','已投递')])
        self.db.commit()
        self.assertEqual([x['id'] for x in w.state(self.db)['jobs']],[other])
        self.assertTrue(self.db.execute('SELECT 1 FROM jobs WHERE id=?',(k,)).fetchone())

    def test_recommendations_only_store_valid_codes(self):
        import local_tools, job_links
        from types import SimpleNamespace
        job_links.config(self.db)
        tab=SimpleNamespace(url='https://www.shixiseng.com/',evaluate=lambda script,*a:
            ['inn_example','inn_example','bad'] if script==local_tools.RECOMMENDED else False)
        local_tools.read_recommended(SimpleNamespace(pages=[tab]),self.db)
        self.assertEqual(job_links.recommendation_urls(self.db),['https://www.shixiseng.com/intern/inn_example'])
        w.change(self.db,dict(action='sxsForget'))
        self.assertFalse(job_links.recommendation_urls(self.db))


    def test_public_recommendations(self):
        import job_links
        link='<a href="/intern/inn_example">Example</a>'
        page='<div class="new_job_name">Sample</div><a class="com-name">Example</a><div class="job_detail">Description</div><span class="job_position">示例市</span><div class="content_left">截止日期：2099-01-01</div><div class="resume_apply">投个简历</div>'
        def fetch(url):
            return (link if '/interns?' in url else page+link.replace('example','other')),None
        rows=[]
        with patch.object(job_links,'download',side_effect=fetch), patch.object(job_links.time,'sleep'):
            job_links.sxs_search('示例市',['Sample'],'2098-01-01',lambda:False,lambda w,n,e,r:rows.extend(r))
        self.assertEqual(len({r['url'] for r in rows}),2)

    def test_salary_periods(self):
        monthly=w.portfolio.monthly_pay
        for text,expected in [('实习工资 6–8K/月','6–8K/月'),('月薪 6000-8000 元','6000-8000 元'),('日薪 200 元/天',''),('房补 2000元/月',''),('未披露（AI估算：4.0–6.0千/月）',''),('面议','')]:
            with self.subTest(text=text):
                self.assertEqual(monthly(text),expected)

    def test_delay_prediction(self):
        import preferences
        jobs={str(i):dict(self.row,title='软件开发实习',days=4) for i in range(6)}
        jobs['5']['title']='机械研发实习'
        jobs['5']['days']=2
        for k in ['0','1']:
            preferences.hold(self.db,dict(job=k,item=jobs[k],op='holdAdd'))
        def sample():
            return preferences.evaluate(self.db,jobs,{},set(['2','5']))[0]
        p=sample()
        self.assertEqual(p['delay']['count'],4)
        self.assertEqual(p['predictions']['3']['examples'],3)
        self.assertEqual(p['predictions']['3']['rate'],58)
        preferences.hold(self.db,dict(job='0',op='holdMove'))
        self.assertEqual(sample()['delay']['held'],1)
        self.assertEqual(sample()['delay']['count'],4)

    def test_official_search_routing(self):
        import job_search
        with patch.object(job_search,'login',return_value=True):
            self.assertEqual(job_search.settings(self.db,dict(search='codex'))['search'],'codex')
        with patch.object(job_search,'run_codex',return_value={'jobs':[self.row,dict(self.row,url='http://example.invalid/job')]}) as call:
            result=w.change(self.db,dict(action='publicSearch',query='公开技术实习'))
            self.assertEqual(result['count'],1)
            self.assertTrue(call.call_args.args[-1])
        with patch.object(job_search,'login',return_value=False),patch.object(job_search,'api_key',return_value=''):
            self.assertIn('problem',job_search.settings(self.db,dict(search='openai')))
            self.assertIn('problem',job_search.settings(self.db,dict(search='codex')))

    def test_official_model_consent(self):
        import job_search
        import model_router
        d=dict(op='modelSave',provider='codex')
        with patch.object(job_search,'login',return_value=True),patch.object(model_router,'models',return_value=[]):
            self.assertIn('problem',model_router.settings(self.db,d))
            self.assertEqual(model_router.settings(self.db,dict(d,consent=True))['provider'],'codex')
            with patch.object(job_search,'run_codex',return_value={'check':'ok'}) as call:
                model_router.complete(self.db,'test',['check'])
                self.assertFalse(call.call_args.args[-1])

    def test_preference_rules_and_restore(self):
        import preferences
        jobs={str(i):dict(self.row,company=f'Example {i}',title='机械设计实习',days=5) for i in range(6)}
        hidden={k:x for k,x in jobs.items() if k!='5'}
        summary,risks,auto=preferences.evaluate(self.db,jobs,hidden,set())
        self.assertEqual(summary['samples'],5)
        self.assertIn('5',auto)
        self.assertEqual(risks['5']['level'],'高')
        self.assertFalse(preferences.evaluate(self.db,jobs,hidden,{'5'})[2])
        preferences.remember(self.db,'5',jobs['5'],False)
        self.assertFalse(preferences.evaluate(self.db,jobs,hidden,set())[2])
        self.assertEqual(preferences.evaluate(self.db,jobs,hidden,set())[0]['samples'],5)

    def test_work_modes(self):
        import portfolio
        cases={
            '线上':['支持远程实习','可居家办公','工作地点：远程','可远程或现场办公','每周到岗两天，其余时间可远程','Remote internship','混合办公'],
            '线下':['每周到岗 4 天','现场实习','不支持远程办公','只接受线下','线下面试，需要线下办公'],
            '办公方式待核':['每周 3 天','线上面试','线下调试','线上问题排查','远程技术支持','尽快到岗','不要求每日坐班','远程实习待确认','不支持纯远程实习','']}
        for mode,examples in cases.items():
            for jd in examples:
                with self.subTest(jd=jd):
                    self.assertEqual(portfolio.work_mode(dict(jd=jd)),mode)

    def test_move_intent_to_applied(self):
        key=w.upsert(self.db,self.row)
        def call(op,**kw):
            return w.change(self.db,dict(action='portfolio',job=key,op=op,**kw))
        call('intentAdd',item=self.row)
        self.db.execute("UPDATE intent_jobs SET current=1,status='生成中' WHERE job=?",(key,))
        self.db.execute("INSERT INTO intent_versions(id,job) VALUES(1,?)",(key,))
        self.assertIn('problem',call('intentApplied',current=1))
        self.db.execute("UPDATE intent_jobs SET status='已审核'")
        self.assertIn('problem',call('intentApplied',current=2))
        self.assertTrue(call('intentApplied',current=1)['applied'])
        self.assertIn('problem',call('intentApplied',current=1))
        self.assertFalse(call('intentList')['rows'])
        self.assertEqual(w.state(self.db)['jobs'][0]['stage'],'已投递')
        self.assertEqual(self.db.execute('SELECT count(*) FROM intent_versions').fetchone()[0],1)
        self.db.execute("UPDATE intent_jobs SET active=1")
        self.db.execute("UPDATE jobs SET stage='面试'")
        self.assertTrue(call('intentApplied',current=1)['applied'])
        self.assertEqual(w.state(self.db)['jobs'][0]['stage'],'面试')

    def test_exclude_from_intent(self):
        key=w.upsert(self.db,self.row)
        def call(op,**extra):
            return w.change(self.db,dict(action='portfolio',job=key,op=op,**extra))
        call('intentAdd',item=self.row)
        self.db.execute("UPDATE intent_jobs SET status='生成中' WHERE job=?",(key,))
        self.assertIn('problem',call('intentExclude'))
        self.db.execute("UPDATE intent_jobs SET status='待审核' WHERE job=?",(key,))
        self.db.execute("INSERT INTO intent_versions(id,job) VALUES(1,?)",(key,))
        self.assertTrue(call('intentExclude')['excluded'])
        self.assertFalse(call('intentList')['rows'])
        self.assertEqual(self.db.execute('SELECT decision FROM preference_events WHERE job=?',(key,)).fetchone()[0],'hide')
        self.assertEqual(self.db.execute('SELECT count(*) FROM intent_versions WHERE job=?',(key,)).fetchone()[0],1)
        w.change(self.db,dict(action='restore',id=key))
        self.assertEqual(w.state(self.db)['jobs'][0]['id'],key)

    def test_mutually_exclusive_lists(self):
        key=w.upsert(self.db,self.row)
        self.db.commit()
        def call(op,**extra):
            return w.change(self.db,dict(action='portfolio',job=key,op=op,**extra))
        call('intentAdd',item=self.row)
        self.assertFalse(w.state(self.db)['jobs'])
        call('holdAdd')
        self.assertIn(key,w.state(self.db)['held'])
        self.assertIn(key,w.state(self.db)['portfolio']['heldReadiness'])
        self.assertFalse(call('intentList')['rows'])
        call('holdMove')
        self.assertFalse(w.state(self.db)['held'])
        self.assertEqual(call('intentList')['rows'][0]['job'],key)
        call('intentRemove')
        self.assertEqual(w.state(self.db)['jobs'][0]['id'],key)
        call('holdAdd',item=self.row)
        self.assertFalse(w.state(self.db)['jobs'])
        call('holdRestore')
        self.assertEqual(w.state(self.db)['preferences']['samples'],0)
        self.assertEqual(w.state(self.db)['jobs'][0]['id'],key)

    def test_model_config_boundaries(self):
        import model_router as router
        def save(provider,url,**extra):
            return router.settings(self.db,dict(op='modelSave',provider=provider,model='demo',endpoint=url,**extra))
        with patch.object(router,'models',return_value=[]):
            self.assertIn('problem',save('api','https://example.invalid/v1'))
            self.assertIn('problem',save('local','https://example.invalid/v1'))
            self.assertIn('problem',save('api','http://example.invalid/v1',consent=True))
            result=save('local','http://127.0.0.1:1234/v1',token='fictional-value')
            self.assertTrue(result['hasToken'])
            self.assertNotIn('fictional-value',str(result))
            self.assertNotIn('fictional-value',str(router.config(self.db)))
            with patch.object(router.http.client,'HTTPConnection') as client:
                response=client.return_value.getresponse.return_value
                response.status=200
                response.read.return_value=w.json.dumps(dict(choices=[dict(message=dict(content='{"check":"ok"}'))]))
                self.assertEqual(router.complete(self.db,'test',['check'])[1]['check'],'ok')
                self.assertEqual(client.return_value.request.call_args.args[1],'/v1/chat/completions')
            self.assertFalse(save('ollama','')['hasToken'])


    def test_parallel_generation(self):
        import intent, threading
        db=self.db
        path=db.execute('PRAGMA database_list').fetchone()[2]
        db.execute("INSERT INTO evidence(id,kind,name,notes,confirmed) VALUES(1,'原始简历','样例',?,1)",('示例同学\n\n开发测试系统。',))
        db.commit()
        with patch.object(intent,'CODEX_ONLY',True):
            self.assertEqual(intent.parallelism(),12)
        calls=[]
        barrier=threading.Barrier(12,timeout=4)
        def fake(conn,job,request):
            key=job['id']
            calls.append(key)
            barrier.wait()
            return [key],key,key.encode(),[],'sample'
        with patch.object(intent,'generate',side_effect=fake), patch.object(intent,'parallelism',return_value=12):
            for key in 'abcdefghijklmnopqrstuvwx':
                intent.action(db,dict(op='intentAdd',job=key,item=dict(title='测试',company='示例',jd='测试')))
            result=intent.action(db,dict(op='intentBatch',base=1))
            self.assertEqual(result['parallelism'],12)
            thread=intent._workers.get(path)
            if thread:thread.join(12)
            self.assertCountEqual(calls,list('abcdefghijklmnopqrstuvwx'))
            rows=list(db.execute('SELECT job,greeting,pdf FROM intent_versions'))
            self.assertEqual(len(rows),24)
            for key,greeting,pdf in rows:
                self.assertEqual((key,key.encode()),(greeting,pdf))


    def test_stop_and_clear_round(self):
        import threading
        import intent
        db=self.db
        path=db.execute('PRAGMA database_list').fetchone()[2]
        def call(op,**kw):return intent.action(db,dict(op='intent'+op,**kw))
        db.execute("INSERT INTO evidence(id,kind,name,notes,confirmed) VALUES(1,'原始简历','样例',?,1)",('示例同学\n\n开发测试系统。',))
        db.commit()
        def add(job):
            call('Add',job=job,item=dict(title='测试',company='示例',jd='Python 自动化测试'))
        def wait():
            thread=intent._workers.get(path)
            if thread:thread.join(10)
            return call('List')
        entered=threading.Event()
        release=threading.Event()
        def fake(*a):
            entered.set()
            release.wait(6)
            return ['示例','测试'],'测试',b'%PDF',[],'sample'
        with patch.object(intent,'generate',side_effect=fake):
            add('a')
            add('b')
            call('Batch',base=1)
            assert entered.wait(3)
            thread=intent._workers[path]
            call('Stop')
            release.set()
            thread.join(10)
            assert not call('List')['group']
            call('Batch',base=1)
            group=wait()['group']
            assert len(group)==2
            add('c')
            release.clear()
            entered.clear()
            call('Redo',deleteFirst=True,expected=group,base=1)
            assert entered.wait(3)
            assert not db.execute('select 1 from intent_versions').fetchone()
            release.set()
            data=wait()
            assert set(data['group'])=={'a','b'} and data['group']!=group
            assert data['rows'][-1]['status']=='待生成'
            assert 'problem' in call('Clear',expected=group)
            assert not call('Clear',expected=data['group'])['group']
            assert not db.execute('select 1 from intent_versions').fetchone()

    def test_task_readiness(self):
        import mastery
        pf=w.portfolio
        docs=[dict(id=1,name='例子',notes='编程开发  Python、C++、Git。负责 Python 后端开发。使用团队训练的模型，完成端侧部署。')]
        profile=mastery.profile(self.db,docs*2,pf.skills,pf.SKILLS)
        self.assertEqual(profile['Git']['current'],1)
        self.assertEqual(profile['模型训练']['current'],0)
        self.assertEqual(profile['端侧部署']['current'],3)
        job=dict(id='demo',title='开发',jd='使用 Python 或 Java。完成模型训练。Git 优先。')
        held={str(i):{'Python','模型训练'} for i in range(3)}
        result=mastery.assess(job,profile,pf.skills,held)
        self.assertEqual({t['area'] for t in result['tasks']},{'Python','模型训练'})
        self.assertTrue(result['holdHint'])
        self.assertFalse(mastery.assess(job,profile,pf.skills,{'other':held['0']})['holdHint'])
        pf.action(self.db,dict(op='studyLevels',values={'模型训练':3}))
        updated=mastery.profile(self.db,docs,pf.skills,pf.SKILLS)
        ready=mastery.assess(job,updated,pf.skills,held)
        self.assertEqual(ready['label'],'较大')
        self.assertFalse(ready['holdHint'])
        self.assertEqual(mastery.assess(dict(job,titleOnly=True),updated,pf.skills)['label'],'待核')
        pf.action(self.db,dict(op='studyLevels',values={'模型训练':None}))
        self.assertEqual(mastery.profile(self.db,docs,pf.skills,pf.SKILLS)['模型训练']['current'],0)

    def test_header_privacy(self):
        import resume_layout as layout
        raw = ('<style>.contact-grid{display:grid}</style><body><header>Sample <div class="contact-grid">'
               '<span>学号：123456</span> <span>Contact</span> <span>Phone</span> <span>Link</span></div></header>'
               '<section><article><li>Project 123456</li></article></section></body>').encode()
        self.db.execute("INSERT INTO evidence(id,kind,name,filename,raw) VALUES(1,'原始简历','sample','sample.html',?)",(raw,))
        style, blocks = layout.native(self.db, 1)
        self.assertIn('求职：按岗位填写', blocks[0])
        layout.contact_role(style, blocks, '后台开发实习生')
        self.assertEqual(blocks, ['Sample 求职：后台开发 Contact Phone Link', 'Project 123456'])
        self.assertNotIn('学号', layout.document(blocks, style))
        self.assertEqual(self.db.execute('SELECT raw FROM evidence WHERE id=1').fetchone()[0], raw)
        self.assertNotIn(0, style['editable'])

    def test_review_terms(self):
        import intent
        terms=intent.review_terms({'jd':'每周至少 3 天，6000-8000 元/月'}, {'days_header':5})
        self.assertIn('6000-8000',terms['pay'])
        self.assertEqual(terms['days'],'页首 5 天/周 · 正文 3 天/周')
        self.assertEqual(intent.review_terms({},{}),dict(pay='待核实',days='待核实'))
        self.assertEqual(intent.review_terms({'jd':'200-300/天 4天／周'},{}),dict(pay='200-300/天',days='4 天/周'))

    def test_review_selected_edits(self):
        import intent, json
        db=self.db
        intent.init(db)
        blocks=['Header','Project','Test system','Write report','Other']
        style=dict(body='sample',editable=[2,3],groups={'p1':[2,3]},order={})
        info=dict(layout=style,source=blocks.copy(),version=1)
        x=dict(id='a',title='Test',company='Example',jd='Test software')
        db.execute("INSERT INTO intent_versions(id,job,blocks,greeting,model) VALUES(1,'a',?,'Test hello','example')",(json.dumps(blocks),))
        db.commit()
        for bad in ({'edits':{'0':dict(text='wrong',mode='keep')}},{'order':{'p1':[2,4]}},{'order':{'p1':[2,2]}}):
            with self.assertRaises(ValueError):
                intent.prepare_review(info,blocks,bad)
        plan=dict(order={'p1':[3,2]},edits={'2':dict(text='Testing',mode='keep')})
        info['reviewEdits']=intent.prepare_review(info,blocks,plan)
        with patch.object(intent.resume_layout,'render',return_value=(b'pdf',[])),patch.object(intent,'ask') as ask:
            result=intent.generate(db,x,info)
            ask.assert_not_called()
            self.assertEqual(result[0][2],'Testing')
            self.assertEqual(result[1],'Test hello')
            self.assertEqual(style['order']['p1'],[3,2])
            edits={'2':dict(text=blocks[2],mode='short'),'3':dict(text=blocks[3],mode='long')}
            info['reviewEdits']=intent.prepare_review(info,blocks,dict(edits=edits))
            ask.return_value=('test',dict(rewrites=json.dumps({'2':'Test','3':'Write test report'}),greeting='Test hello'))
            result=intent.generate(db,x,info)
            self.assertEqual(result[0],['Header','Project','Test','Write test report','Other'])
            self.assertEqual(set(ask.call_args.args[1]['指定条目']),{'2','3'})
            ask.return_value=('test',dict(rewrites='{}',greeting='Test hello'))
            with self.assertRaises(ValueError):
                intent.generate(db,x,info)


    def test_project_profiles(self):
        import resume_layout as layout
        from bs4 import BeautifulSoup
        a=dict(terms=['report','charts'],skills=[['Tools','Example']],projects=[
            ['Dashboard','Developer',['Built a chart']],['Demo','Tester',['Tested UI']]],other=['Example'])
        b=dict(terms=['annual report','graphs'])
        self.assertIs(layout.project_profile([a,b],dict(title='Annual Report',jd='charts')),b)
        self.assertIs(layout.project_profile([a,b],dict(jd='charts and report')),a)
        self.assertIsNone(layout.project_profile([a,b],dict(jd='report')))
        root=BeautifulSoup('<header>Fixed</header><div class="skill-row"><span class="cat"></span><span class="items"></span></div>'
            '<article class="project"><h3 class="title"></h3><p class="role"></p><ul><li></li></ul></article>'
            '<ul class="honors"><li>Fixed award</li></ul><ul class="honors"><li></li></ul>','html.parser')
        layout.fill_projects(root,a)
        self.assertEqual([e.text for e in root.select('.title')],['Dashboard','Demo'])
        self.assertEqual(root.header.text,'Fixed')
        self.assertEqual(root.select_one('ul.honors').text,'Fixed award')
        self.assertEqual(root.select_one('.items').text,'Example')

    def test_native_layout(self):
        import resume_layout as layout
        from bs4 import BeautifulSoup
        raw=b"""<style>.project{color:navy}</style><body><header>Sample</header>
        <section><article class="project"><h3>One</h3><ul><li>First</li><li>Second</li></ul></article>
        <article class="project"><h3>Two</h3><ul><li>Third</li></ul></article></section>
        <script>bad()</script></body>"""
        self.db.execute("INSERT INTO evidence(id,kind,name,filename,raw) VALUES(1,'原始简历','sample','sample.html',?)",(raw,))
        style,blocks=layout.native(self.db,1)
        self.assertEqual(style['editable'],[2,3,5])
        self.assertEqual(blocks[0],'Sample')
        with self.assertRaises(ValueError):
            layout.set_order(style,{'p1':[2,5]})
        layout.set_order(style,{'projects':[4,1],'p1':[3,2]})
        blocks[3]='Second revised'
        doc=BeautifulSoup(layout.document(blocks,style),'html.parser')
        self.assertEqual(doc.header.text,'Sample')
        self.assertEqual([t.text for t in doc.select('li')],['Third','Second revised','First'])
        self.assertIsNone(doc.script)

    def test_html_layout(self):
        import resume_layout
        raw=b'<style>.project {color:navy}</style><script>window.bad()</script><p>old text</p>'
        self.db.execute("INSERT INTO evidence(id,kind,name,filename,raw) VALUES(1,'原始简历','sample','sample.html',?)",(raw,))
        layout=resume_layout.stylesheet(self.db,1)
        html=resume_layout.document(['Sample','项目经历','Demo\n<example>'],layout)
        self.assertIn('color:navy',html)
        self.assertIn('&lt;example&gt;',html)
        self.assertNotIn('window.bad',html)
        self.assertNotIn('old text',html)

    def test_resume_round(self):
        import intent
        import json
        path=self.db.execute('PRAGMA database_list').fetchone()[2]
        def call(op,**data):
            result=w.change(self.db,dict(action='portfolio',op='intent'+op,**data))
            thread=intent._workers.get(path)
            if thread:
                thread.join(10)
                self.assertFalse(thread.is_alive())
            return result
        self.db.execute("INSERT INTO evidence(id,kind,name,notes,confirmed) VALUES(1,'原始简历','样例',?,1)",
                        ('示例同学\n\n整理公开资料并撰写说明。',))
        self.db.commit()
        def sample(db,payload,fields):
            self.assertEqual(payload['用户约束'],'请精简')
            return 'sample',dict(edits='{"1":"整理公开资料。"}',greeting='您好，想了解 Demo。')
        with patch.object(intent,'ask',side_effect=sample),patch.object(intent,'pdf_document',return_value=(b'%PDF-example',[])):
            for job in ['a','b']:
                call('Add',job=job,item=self.row)
                call('Batch',base=1,prompt='请精简')
            group=call('List')['group']
            self.assertEqual(list(group),['b'])
            self.assertIn('problem',call('Redo',expected={},base=1))
            with patch.object(intent,'ask',side_effect=ValueError('模型未完成')):
                call('Redo',expected=group,base=1)
            self.assertEqual(call('List')['group'],group)
            call('Redo',expected=group,base=1)
            self.assertNotEqual(call('List')['group'],group)
            saved=list(self.db.execute('SELECT job,id,feedback FROM intent_versions ORDER BY id'))
            self.assertEqual([r[0] for r in saved],['a','b'])
            self.assertNotIn(saved[-1][1],group['b'])
            self.assertEqual(json.loads(saved[-1][2])['source'][1],'整理公开资料并撰写说明。')

    def test_manual_and_whole_revision(self):
        import intent, json
        from unittest.mock import patch
        key=w.upsert(self.db,self.row)
        def call(op, **kw):
            return w.change(self.db,dict(action='portfolio',op='intent'+op,job=key,**kw))
        self.assertEqual(call('Add',item=self.row)['rows'][0]['url'],self.row['url'])
        snap=self.db.execute('SELECT snapshot FROM intent_jobs WHERE job=?',(key,)).fetchone()[0]
        original=['示例姓名','项目开发','接口测试']
        self.db.execute("INSERT INTO intent_versions(id,job,blocks,feedback,snapshot,greeting) VALUES(1,?,?,?,?,?)",
                        (key,json.dumps(original),json.dumps(dict(source=original)),snap,'示例问候'))
        self.db.execute("UPDATE intent_jobs SET current=1,status='已审核' WHERE job=?",(key,))
        args=dict(version=1,current=1,edits={'1':'手动改稿'})
        with patch.object(intent,'pdf_document',return_value=(b'%PDF-test',[])):
            v=call('Manual',**args)['version']
            self.assertIn('problem',call('Manual',**args))
            self.assertEqual(self.db.execute("select count(*) from intent_versions").fetchone()[0],2)
            with patch.object(intent,'ask',return_value=('local',dict(edits='{"1":"项目联调","2":"回归测试"}',greeting='您好'))) as model:
                blocks,*_=intent.generate(self.db,json.loads(snap),dict(source=original,version=v,whole=True,note='精简全文'))
                self.assertEqual(blocks,['示例姓名','项目联调','回归测试'])
                self.assertEqual(model.call_args.args[1]['当前版本可编辑段落']['1'],'手动改稿')
                self.assertNotIn('0',model.call_args.args[1]['当前版本可编辑段落'])

    def test_intent_batch_and_revision(self):
        import intent
        def call(op, **data):
            return w.change(self.db,dict(action='portfolio',op='intent'+op,**data))
        path=self.db.execute('PRAGMA database_list').fetchone()[2]
        def wait():
            thread=intent._workers.get(path)
            if thread:
                thread.join(10)
                self.assertFalse(thread.is_alive())
            return call('List')['rows']
        self.db.execute("insert into evidence(id,kind,name,notes,confirmed) values(1,'原始简历','样例',?,1)",
                        ('示例同学\n\n项目经历\n\n示例项目\n使用 Python 实现接口测试。',))
        self.db.execute("""insert into fit_settings values(1,'{"base":1}')""")
        self.db.commit()
        call('Add',job='a',item=dict(self.row,jd=''))
        call('Add',job='b',item=self.row)
        call('Add',job='b',item=self.row)
        with patch.object(intent,'ask',side_effect=[
            ('local',dict(edits='{"2":"示例项目\\n使用 Python 完成接口测试。"}',greeting='您好，我想应聘 Demo。')),
            ('local',dict(revision='示例项目\n完成接口测试。',greeting='您好，想了解 Demo。'))
        ]),patch.object(intent,'pdf_document',return_value=(b'%PDF-example',[])):
            call('Batch')
            failed,ready=wait()
            self.assertEqual([failed['status'],ready['status']],['失败','待审核'])
            call('Batch')
            self.assertEqual(wait()[1]['version'],ready['version'])
            call('Revise',job='b',version=ready['version'],part=2,note='请精简')
            new=wait()[1]
            import json
            versions=list(self.db.execute('select blocks,greeting from intent_versions order by id'))
            self.assertEqual(len(versions),2)
            a,b=[json.loads(v[0]) for v in versions]
            self.assertEqual(a[:2],b[:2])
            self.assertNotEqual(a[2],b[2])
            self.assertTrue(all(v[1] for v in versions))
            call('Approve',job='b',version=new['version'])
            self.assertEqual(wait()[1]['status'],'已审核')
            call('Remove',job='b')
            self.assertEqual(len(wait()),1)


    def test_hidden_job_survives_refresh(self):
        key=w.upsert(self.db,self.row)
        w.change(self.db,dict(action="hide",id=key))
        w.upsert(self.db,dict(self.row,jd="Updated"))
        w.upsert(self.db,dict(self.row,url="https://example.invalid/jobs/2"))
        self.assertEqual([key],[r["id"] for r in w.state(self.db)["jobs"] if r["hidden"]])
        w.change(self.db,dict(action="restore",id=key))
        self.assertFalse(any(r["hidden"] for r in w.state(self.db)["jobs"]))

    def test_platform(self):
        key=w.upsert(self.db,self.row)
        for status in ("投递成功","被查看","面试","面试"):
            w.local.save(self.db,[("inn_example","Example","Demo",status)])
        state=w.state(self.db)
        self.assertEqual(len(state["applications"]),1)
        self.assertEqual(state["jobs"][0]["stage"],"面试")
        self.assertEqual(w.local.stage("初筛 · 待定"),"applied")
        self.assertEqual(w.local.stage("不合适"),"rejected")

    def test_portfolio_confirmation_and_removal(self):
        def call(op,**args):
            return w.change(self.db,dict(action="portfolio",op=op,**args))
        key=w.upsert(self.db,dict(self.row,title="后端开发",jd="要求掌握 Python 和 SQL。Docker 优先。"))
        text="用 Python 实现了批处理，实测 8 ms。熟悉 SQL。未使用 Docker。"
        item=call("add",kind="个人描述",name="sample",text=text)["id"]
        def fit():return w.state(self.db)["portfolio"]["fits"][key]
        self.assertEqual(fit()["label"],"待补资料")
        call("review",key=item,notes=text,confirmed=True)
        self.assertEqual(fit()["hit"],["Python"])
        self.assertEqual(fit()["thin"],["SQL"])
        self.assertEqual(fit()["bonus"],["Docker"])
        self.assertEqual(fit()["refs"][0]["id"],item)
        self.assertTrue(w.state(self.db)["portfolio"]["practice"][0]["measured"])
        call("delete",key=item)
        self.assertFalse(fit()["refs"])

    def test_talent_pool_progress(self):
        key=w.upsert(self.db,self.row)
        w.change(self.db,dict(action="follow",id=key,stage="已进入人才库",note="example"))
        w.local.save(self.db,[("inn_example","Example","Demo","被查看")])
        record=w.state(self.db)["jobs"][0]
        self.assertEqual(record["stage"],"已进入人才库")
        self.assertEqual(record["note"],"example")
        self.assertEqual(w.local.stage("已进入人才库"),"talent_pool")
        self.assertEqual(w.local.stage("不合适"),"rejected")
        self.assertEqual(w.local.stage("投递成功"),"applied")

    def test_source_files(self):
        import io, zipfile, base64
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,"w") as z:
            z.writestr("src/main.py","print(42)")
            z.writestr("../escape.py","excluded")
            z.writestr("secret.txt","excluded")
        payload=base64.b64encode(buf.getvalue()).decode()
        row=dict(action="portfolio",op="add",kind="源代码",name="sample",filename="code.zip",file=payload)
        key=w.change(self.db,row)["id"]
        self.assertTrue(w.change(self.db,row)["duplicate"])
        result=w.portfolio.action(self.db,dict(op="read",key=key))
        self.assertIn("print(42)",result["original"])
        self.assertNotIn("excluded",result["original"])
        self.assertFalse(result["confirmed"])
        self.assertEqual(w.portfolio.action(self.db,dict(op="file",key=key))["content"],payload)
        with self.assertRaises(ValueError):
            w.change(self.db,dict(row,url="http://localhost/"))

    def test_estimates_and_constraints(self):
        p=w.portfolio
        v=p.action(self.db,dict(op="add",kind="原始简历",name="Demo",text="demo"))
        p.action(self.db,dict(op="review",key=v["id"],notes="使用 Python 完成开发。",confirmed=True))
        jobs=[dict(self.row,id=str(i),title="数据分析",jd="熟悉 Python 或 Java。每周4天。",pay=100+i*10) for i in range(5)]
        self.assertIsNone(p.report(self.db,jobs[:2])["salary"]["p50"])
        result=p.report(self.db,jobs)
        self.assertEqual(result["salary"]["p50"],120)
        self.assertEqual(result["salary"]["band"],[110,130])
        p.action(self.db,dict(op="settings",days=2))
        result=p.report(self.db,jobs)
        self.assertEqual(result["fits"]["0"]["label"],"条件冲突")
        self.assertFalse(result["salary"]["n"])

    def test_brief_is_local_and_requires_acceptance(self):
        p=w.portfolio
        def call(op,**kw):return p.action(self.db,dict(op=op,**kw))
        self.assertIn("problem",call("generateBrief"))
        doc=call("add",kind="个人描述",name="PRIVATE_NAME",text="PRIVATE_BODY")
        call("review",key=doc["id"],notes="PRIVATE_BODY 用 Python 开发工具",confirmed=True)
        reply=dict(focus="开发工具",strength="熟悉 Java",next="补测试")
        with patch.object(p,"loopback",side_effect=[
            {"models":[dict(name="demo",size=1000)]},{"response":w.json.dumps(reply)}]) as model:
            preview=call("generateBrief")
            self.assertNotIn("Java",preview["preview"]["strength"])
            prompt=model.call_args.args[1]["prompt"]
            self.assertIn("Python",prompt)
            self.assertNotIn("PRIVATE",prompt)
        self.assertIsNone(call("list")["brief"])
        call("saveBrief",**preview)
        self.assertEqual(call("list")["brief"]["focus"],reply["focus"])
        with patch.object(p,"loopback",side_effect=OSError):
            self.assertIn("problem",call("generateBrief"))
        self.assertIsNotNone(call("list")["brief"])
        call("review",key=doc["id"],notes="修改了材料",confirmed=False)
        self.assertIsNone(call("list")["brief"])
        self.assertIn("problem",call("saveBrief",**preview))

    def test_role_tags(self):
        for title, expected in [('电气研发','电气研发'),('机械研发','机械研发'),('硬件测试','硬件测试'),('软件测试','软件测试'),('数据开发','数据工程')]:
            with self.subTest(title=title):
                brief=w.portfolio.short_jd(dict(title=title+'实习',jd='编写测试文档'), '其他方向')
                self.assertEqual(brief['topic'],expected)
        brief=w.portfolio.short_jd(dict(title='实习',jd='参与机械设计'), '其他方向')
        self.assertEqual(brief['topic'],'机械研发')

    def test_short_jd_and_start(self):
        p=w.portfolio
        row=dict(self.row,title="软件测试实习生",jd="岗位职责：负责回归测试与接口验证。要求掌握 Python。2028年1月3日前到岗。")
        brief=p.short_jd(row,"测试与质量")
        self.assertEqual(brief,dict(topic="软件测试",work="回归测试与接口验证"))
        self.assertIn("仅有职位名称",p.short_jd(dict(row,titleOnly=True),"")["work"])
        p.action(self.db,dict(op="settings",start="2028-01-04"))
        self.assertTrue(p.constraints(row,p.settings(self.db))[0])
        with self.assertRaises(ValueError):
            p.action(self.db,dict(op="settings",start="2028-02-31"))

    def test_suggestion_samples(self):
        p=w.portfolio
        rows=[dict(self.row,days=x,jd="至少实习3个月") for x in (2,3,4,5)]
        tips=p.recommendations(rows,p.dt.date(2030,1,1))
        self.assertEqual(tips["start"],"2030-01-14")
        self.assertEqual(tips["days"],dict(value=4,n=4,covered=3,fewer=2))
        self.assertEqual(tips["months"]["value"],3)
        self.assertIsNone(p.recommendations(rows[:2])["months"]["value"])

    def test_new_database(self):
        for key in ("jobs","feeds","versions","events"):
            self.assertFalse(w.state(self.db)[key])

    def test_refresh_preserves_progress(self):
        key = w.upsert(self.db, self.row)
        w.change(self.db, dict(action="follow", id=key, stage="面试", due="2030-01-01"))
        for value in ("draft one","draft two"):
            w.change(self.db, dict(action="version", id=key, body=value))
        w.upsert(self.db, dict(self.row, jd="参与新版测试流程和工具设计。"))
        data = w.state(self.db)
        self.assertEqual(len(data["jobs"]),1)
        self.assertIn("新版", data["jobs"][0]["summary"])
        self.assertEqual(data["jobs"][0]["stage"], "面试")
        self.assertEqual([v["body"] for v in data["versions"]],["draft two","draft one"])

    def test_boundaries(self):
        with patch.dict(os.environ, {"JOBFLOW_HOME":str(w.ROOT / "data")}):
            with self.assertRaises(ValueError):
                w.connect()
        for url in ("http://example.invalid", "https://example.invalid/jobs?session=demo", "file:///demo"):
            with self.assertRaises(ValueError):
                w.public_url(url)
        with self.assertRaises(ValueError):
            w.check_feed("lever", "../example")

    def test_public_sources(self):
        for kind, data in [
            ("greenhouse", {"jobs":[dict(title="demo",absolute_url=self.row["url"],content="&lt;p&gt;demo&lt;/p&gt;")]}),
            ("lever", [dict(text="demo",hostedUrl=self.row["url"],descriptionPlain="demo")])
        ]:
            with patch.object(w, "fetch", return_value=data):
                self.assertEqual(w.refresh(self.db, kind, "sample"),1)
        self.assertEqual(w.state(self.db)["jobs"][0]["jd"],"demo")

    def test_rollback(self):
        with self.assertRaises(ValueError):
            with self.db:
                w.change(self.db,dict(action="import",rows=[self.row,dict(self.row, url="")]))
        self.assertEqual(w.state(self.db)["jobs"],[])
