"""Package the atlas and all assets into a single offline-capable HTML document."""
import base64
import gzip
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
APP=ROOT/"explorer"
def main():
    atlas=json.loads(gzip.decompress((APP/"data/atlas.json.gz").read_bytes()))
    atlas["coast"]=json.loads(gzip.decompress((APP/"data/coastal.json.gz").read_bytes()))
    atlas["findings"]=json.loads((APP/"data/findings.json").read_text())
    atlas["findings"]["figure"]=base64.b64encode((ROOT/"research"/"glider-model-comparison.png").read_bytes()).decode()
    css=(APP/"atlas.css").read_text()
    font=base64.b64encode((APP/"vendor/inter.woff2").read_bytes()).decode()
    css=css.replace("FONT_DATA","data:font/woff2;base64,"+font)
    js="\n".join((APP/f).read_text() for f in ["core.js","basin.js","render.js","coast.js","data.js","netcdf.js","app.js","interact.js"])
    html=(APP/"shell.html").read_text().replace("/*ATLAS_CSS*/",css).replace("/*ATLAS_JS*/",js)
    third_party=(APP/"vendor/three.min.js").read_text()
    licenses="\n".join((APP/"vendor"/p).read_text() for p in ["THREE-LICENSE.txt","inter-license.txt","FISH-PACE-LICENSE.txt"])
    html=html.replace("/*THREE_LIB*/","/*\n"+licenses+"\n*/\n"+third_party+"\n")
    html=html.replace("ATLAS_DATA",json.dumps(atlas,separators=(",",":"),allow_nan=False).replace("<","\\u003c"))
    (ROOT/"index.html").write_text(html)
    print(f"Built index.html ({len(html)/1e6:.1f} MB).")
if __name__=="__main__":
    main()
