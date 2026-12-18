import json,pathlib,subprocess,os
root=pathlib.Path('/Users/wangyijie/Documents/ChatGPT/请帮我看一眼')
text=''.join(chr(x) for x in range(32,127))
for p in pathlib.Path('preview/design').glob('*.json'):
 text+=''.join(n.get('text','') for n in json.load(open(p)).get('nodes',[]))
text+='请选择愿望地点拍摄日期仅寄柬人可见公开授权明确授权无可识别人像已征得人像授权整图遮蔽当前私密照片处理失败请重试网络不可用已保存暂未开放原愿望已删除没有找到这个地点验证码第位'
pathlib.Path('freeze-evidence/figma/font-subset.txt').write_text(text)
fonts={'serif':'notoserifsc-NotoSerifSC[wght].ttf','sans':'notosanssc-NotoSansSC[wght].ttf','inter':'inter-Inter[opsz,wght].ttf'}
env={**os.environ,'PYTHONPATH':'/var/folders/c6/_ydl2jmj3tv6fr56zyhh73bh0000gn/T/mowink-h5-work.nWvMMmVWie/fonttools'}
for name,source in fonts.items():
 subprocess.run(['python3','-m','fontTools.subset',str(root/'style-research/reference-rebuilds/fonts'/source),'--text-file=freeze-evidence/figma/font-subset.txt','--flavor=woff2','--output-file=preview/fonts/'+name+'.woff2','--layout-features=*','--name-IDs=*','--name-languages=*','--notdef-glyph','--notdef-outline','--recommended-glyphs'],env=env,check=True)
