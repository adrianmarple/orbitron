import re
TOK=re.compile(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+')
class Q(str): pass  # quoted string
def parse(t):
    st=[[]]
    for m in TOK.finditer(t):
        s=m.group(0)
        if s=='(': st.append([])
        elif s==')':
            x=st.pop(); st[-1].append(x)
        elif s[0]=='"': st[-1].append(Q(s[1:-1].replace('\\"','"').replace('\\\\','\\')))
        else: st[-1].append(s)
    return st[0]
def dump(x,ind=0):
    if isinstance(x,list):
        simple=all(not isinstance(e,list) for e in x)
        if simple: return '('+' '.join(dump(e) for e in x)+')'
        out='('+' '.join(dump(e) for e in x if not isinstance(e,list))
        for e in x:
            if isinstance(e,list): out+='\n'+'\t'*(ind+1)+dump(e,ind+1)
        return out+'\n'+'\t'*ind+')'
    if isinstance(x,Q): return '"'+x.replace('\\','\\\\').replace('"','\\"')+'"'
    if isinstance(x,float): return ('%.4f'%x).rstrip('0').rstrip('.')
    return str(x)
def find(x,key): return [e for e in x if isinstance(e,list) and e and e[0]==key]
def first(x,key):
    r=find(x,key); return r[0] if r else None
LIB="/Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols/"
_cache={}
def libsym(lib,name):
    if lib not in _cache: _cache[lib]=parse(open(LIB+lib+".kicad_sym").read())[0]
    for e in find(_cache[lib],'symbol'):
        if e[1]==name: return e
    raise KeyError(name)
def flatten(lib,name):
    """Return a symbol with extends resolved, named name."""
    import copy
    s=copy.deepcopy(libsym(lib,name))
    ext=first(s,'extends')
    if not ext: return s
    base=flatten(lib,ext[1])
    out=[e for e in base if not (isinstance(e,list) and e[0] in ('property',))]
    out[1]=Q(name)
    # child props override, keep base props not in child
    cprops={p[1]:p for p in find(s,'property')}
    props=[cprops.pop(p[1],p) for p in find(base,'property')]+list(cprops.values())
    res=[out[0],out[1]]
    for e in out[2:]:
        if isinstance(e,list) and e[0]=='symbol':
            e=copy.deepcopy(e); e[1]=Q(e[1].replace(ext[1],name,1))
        res.append(e)
    # insert props after header items
    idx=next(i for i,e in enumerate(res) if isinstance(e,list) and e[0]=='symbol')
    return res[:idx]+props+res[idx:]
def pins(sym):
    """[(number,name,type,x,y,angle,unit)]"""
    r=[]
    for u in find(sym,'symbol'):
        unit=int(u[1].rsplit('_',2)[-2])
        for p in find(u,'pin'):
            at=first(p,'at'); r.append((first(p,'number')[1],first(p,'name')[1],p[1],float(at[1]),float(at[2]),float(at[3]) if len(at)>3 else 0,unit))
    return r
