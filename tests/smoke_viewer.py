"""Browser regression checks for the packaged atlas. Optionally verify the live relay."""
import argparse
import csv
import json
import re
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def browse(page, feature):
    layers(page)
    page.locator("#features").click()
    page.locator("#featureSelect").select_option(feature)
    page.locator("#featureGo").click()


def layers(page):
    if page.locator("#sidebar").is_hidden():
        page.locator("#layerBtn").click()


def download(page, key, folder):
    with page.expect_download() as info:
        page.locator(f'[data-download="{key}"]').click()
    path = Path(folder) / info.value.suggested_filename
    info.value.save_as(path)
    return path


def coastal_checks(page, url):
    assert page.locator("#mode").input_value() == "coast"
    assert page.locator("#sidebar").is_hidden()
    area = page.locator("#viewport").bounding_box()
    assert area["width"] == 1360 and area["height"] / 840 > .75
    page.locator("#focusCoast").click()
    expect(page.locator("#inspectContent")).to_contain_text("26 of 30")
    page.locator("#coastDay").select_option("29")
    expect(page.locator("#inspectContent")).to_contain_text("No samples")
    page.get_by_text("Daily values in a table").click()
    assert page.locator("#inspectContent tbody tr").count() == 30
    page.locator("#localData").click()
    expect(page.locator("#dataResults")).to_contain_text("2,823")
    with TemporaryDirectory() as folder:
        def rows(key):
            with download(page,key,folder).open() as fp:
                return list(csv.DictReader(fp))
        samples, salinity, paired, ports = [rows(key) for key in ("usgs","gcoos","paired","ports")]
        assert len(samples) == 2823 and len(salinity) == 1199
        assert all(row["quality"] == "QARTOD 1" for row in salinity)
        assert sum(int(row["salinity_samples"]) > 0 for row in paired) == 26
        assert len(paired) == 30 and paired[-1]["mean_practical_salinity"] == ""
        first = [float(row["value"]) for row in samples if row["time_utc"].startswith("2023-06-01")]
        assert abs(float(paired[0]["mean_flow_ft3_s"]) - sum(first) / len(first)) < 1e-8
        assert len(ports) == 1 and ports[0]["total"] == "189775751" and ports[0]["period_end"] == "2023-12-31"
        with page.expect_download() as info:
            page.locator("#manifestData").click()
        manifest = json.loads(info.value.path().read_text())
        assert set(manifest["coastal_source_requests"]) == {"USGS-08211000-archive","GCOOS-CBI_042-archive","USACE-ports-2023"}
        with page.expect_download() as info:
            page.locator("#pythonData").click()
        code = info.value.path().read_text()
        compile(code,"gulf_source_requests.py","exec")
        assert all(u in code for u in manifest["coastal_source_requests"].values())
    page.locator("#shareData").click()
    expect(page.locator("#shareWrap")).to_be_visible()
    selection = page.locator("#shareLink").input_value()
    page.goto(selection)
    page.reload()
    expect(page.locator("#dataResults")).to_contain_text("2,823")
    page.locator("#boundsDetails summary").click()
    page.locator("#qWest").fill("-80")
    expect(page.locator("#queryStatus")).to_contain_text("ordered")
    assert not page.locator("[data-download]").count()
    page.locator("#qEast").fill("-79")
    expect(page.locator("#queryStatus")).to_contain_text("No packaged records")
    page.locator("#drawArea").click()
    page.locator("#viewport").focus()
    page.keyboard.press("Enter")
    expect(page.locator("#areaHint")).to_contain_text("opposite")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowUp")
    page.keyboard.press("Enter")
    expect(page.locator("#dataDialog")).to_be_visible()
    assert page.evaluate("activeQuery.bounds[2] > activeQuery.bounds[0]")
    page.keyboard.press("Escape")
    expect(page.locator("#dataDialog")).to_be_hidden()
    page.goto(url)
    page.wait_for_function("mapW > 0")


def model_download_check(page):
    from scipy.io import netcdf_file

    page.locator("#getData").click()
    page.locator("#qFrom").fill("2020-08-25")
    page.locator("#qTo").fill("2020-08-25")
    page.get_by_text("Water-column depth", exact=True).click()
    page.locator("#qMax").fill("100")
    with TemporaryDirectory() as folder:
        path = download(page,"model",folder)
        with netcdf_file(path,"r",mmap=False) as nc:
            assert nc.Conventions == b"CF-1.8"
            assert set(nc.variables) == {"time","depth","lat","lon","water_temp","salinity","water_u","water_v"}
            assert nc.dimensions["time"] == 1 and max(nc.variables["depth"][:]) <= 100
            assert nc.variables["time"][0] == 1598356800
            var = nc.variables["water_temp"]
            yy,xx = (var.data[0,0] != var._FillValue).nonzero()
            y,x = int(yy[0]),int(xx[0])
            position = [float(nc.variables["lon"][x]),float(nc.variables["lat"][y])]
            expected = page.evaluate("(p) => valueAt('water_temp',...p,0,3)", position)
            assert abs(float(var.data[0,0,y,x]) - expected) < .00001
        with download(page,"glider",folder).open() as fp:
            rows = list(csv.DictReader(fp))
            assert rows and all(row["profile_time_utc"].startswith("2020-08-25") and float(row["depth_m"]) <= 100 for row in rows)
    page.locator("#closeData").click()


def set_range(page, selector, value):
    page.locator(selector).evaluate(
        "(e, v) => {e.value = v; e.dispatchEvent(new Event('input', {bubbles:true}));}", value)


def offline_checks(browser, output):
    context = browser.new_context(viewport={"width": 1360, "height": 840}, offline=True)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    html = (ROOT / "index.html").read_text()
    context.route("http://gulf.test/**",lambda route:route.fulfill(content_type="text/html",body=html))
    page.goto("http://gulf.test/")
    page.wait_for_function("typeof A !== 'undefined' && mapW > 0 && relief.naturalWidth > 0")
    assert page.evaluate("A.dates.length") == 8
    assert page.evaluate("A.glider.length") == 61
    assert page.evaluate("A.fish.length") == 590
    coastal_checks(page,"http://gulf.test/")
    page.locator("#mode").select_option("replay")
    model_download_check(page)
    layers(page)
    page.get_by_role("button", name="Surface temperature", exact=True).click()
    page.locator("#compare").select_option("0")
    set_range(page, "#time", "6")
    expect(page.locator("#legendName")).to_contain_text("Difference")
    expect(page.locator("#dateLabel")).to_have_text("28 Aug 2020")
    page.get_by_role("button", name="Ocean temperature", exact=True).click()
    set_range(page, "#depth", "5")
    expect(page.locator("#depthOut")).to_have_text("60 m")
    page.locator("#compare").select_option("-1")
    page.get_by_role("button", name="Seafloor relief", exact=True).click()
    set_range(page, "#depth", "0")
    page.get_by_role("button", name="3D basin", exact=True).click()
    page.wait_for_function("engine || failedGL")
    assert page.evaluate("engine && engine.geo.attributes.position.count") > 30000
    page.locator("#basinCut").click()
    page.wait_for_function("engine.curtain && engine.mat.clippingPlanes.length === 1")
    before = page.evaluate("state.angle")
    page.locator("#viewport").focus()
    page.keyboard.press("ArrowRight")
    assert before != page.evaluate("state.angle")
    if output:
        page.locator("#home").click()
        page.wait_for_timeout(250)
        with page.expect_download() as info:
            page.locator("#exportMap").click()
        info.value.save_as(output)
        assert output.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
    page.get_by_role("button", name="Section", exact=True).click()
    page.locator("#drawCut").click()
    rect = page.locator("#viewport").bounding_box()
    for x,y in ((.26,.48),(.68,.73)):
        page.mouse.click(rect["x"]+x*rect["width"],rect["y"]+y*rect["height"])
    assert page.evaluate("state.draw === 0 && cutGeometry().total > 200")
    page.locator("#gliderCut").click()
    expect(page.locator("#inspectContent")).to_contain_text("Stommel")
    with page.expect_download() as info:
        page.locator("#getSection").click()
    with info.value.path().open() as fp:
        transect = list(csv.DictReader(fp))
    assert {row["record_type"] for row in transect} == {"HYCOM grid","Glider observation"}
    assert all(float(row["source_offset_km"]) <= 25 for row in transect if row["record_type"] == "Glider observation")
    set_range(page, "#sampleDepth", "16")
    expect(page.locator("#profileReading")).to_contain_text("°C HYCOM")
    old = page.evaluate("state.selected.index")
    page.locator("#cycleProfiles").click()
    page.wait_for_function("(old) => state.selected.index !== old", arg=old)
    page.locator("#cycleProfiles").click()
    layers(page)
    page.locator("#notesNav").click()
    expect(page.locator("#dialog")).to_contain_text("211.1")
    page.locator("#seeFish").click()
    page.locator("#season").select_option("summer")
    page.locator("#effort").check()
    expect(page.locator("#fishCount")).to_contain_text("311")
    page.locator("#season").select_option("fall")
    expect(page.locator("#fishCount")).to_contain_text("230")
    page.locator("#features").click()
    opt = page.locator('#featureSelect optgroup[label="2024 survey stations"] option').first
    page.locator("#featureSelect").select_option(opt.get_attribute("value"))
    page.locator("#featureGo").click()
    expect(page.locator("#inspectContent")).to_contain_text("30 min")
    page.locator("#closeInspect").click()
    page.locator("#guided").click()
    expect(page.locator("#tourLabel")).to_contain_text("1/6")
    page.locator("#guided").click()
    expect(page.locator("#tourLabel")).to_be_hidden()
    page.locator("#play").click()
    expect(page.locator("#play")).to_have_attribute("aria-label", "Pause event")
    page.locator("#play").click()
    page.locator("#mode").select_option("latest")
    expect(page.locator("#liveStatus")).to_contain_text("0 of 8", timeout=18000)
    browse(page, "station:4")
    expect(page.locator("#inspectContent")).to_contain_text("Nueces Delta")
    expect(page.locator("#inspectContent")).to_contain_text("Cached reading")
    page.locator("#closeInspect").click()
    page.set_viewport_size({"width": 390, "height": 800})
    page.locator("#layerBtn").click()
    expect(page.locator("#sidebar")).to_have_class(re.compile("open"))
    page.locator("#closeLayers").click()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    layers(page)
    page.locator("#sourcesBtn").click()
    assert page.locator("#dialog a").count() >= 8
    assert not errors, errors
    context.close()
    print("Passed offline coastal comparison, spatial selection, scientific CSV/NetCDF exports, shared selection, keyboard, replay, WebGL, fisheries, mobile and station fallback.")


def fallback_check(browser):
    page = browser.new_page(viewport={"width": 920, "height": 650})
    page.evaluate("""() => {const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.includes('webgl')?null:original.call(this,type,...args);
    };}""")
    page.set_content((ROOT / "index.html").read_text(), wait_until="load")
    page.locator("#mode").select_option("replay")
    page.get_by_role("button", name="3D basin", exact=True).click()
    page.wait_for_function("failedGL && camProjection !== null")
    page.locator("#basinCut").click()
    assert page.evaluate("cutOpen && picks.length > 0")
    page.close()
    print("Passed software 3D fallback.")


def live_check(browser, url):
    page = browser.new_page()
    page.goto(url)
    page.locator("#mode").select_option("latest")
    expect(page.locator("#liveStatus")).to_contain_text("8 of 8", timeout=30000)
    for idx in (0,4):
        browse(page,f"station:{idx}")
        expect(page.locator("#inspectContent")).to_contain_text("Provider feed")
        page.locator("#closeInspect").click()
    browse(page,"gauge:0")
    expect(page.locator("#inspectContent")).to_contain_text("Provider feed")
    expect(page.locator("#inspectContent")).to_contain_text("ft³/s")
    page.close()
    print("Passed live USGS, NOAA and GCOOS refresh through the local relay.")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-url", help="URL of tools/serve.py for a real provider check")
    parser.add_argument("--export", type=Path, help="Save a scientific view exported by the UI")
    args=parser.parse_args()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=which("chromium"), headless=True,
                                  args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        offline_checks(browser,args.export)
        fallback_check(browser)
        if args.live_url:
            live_check(browser,args.live_url)
        browser.close()

if __name__=="__main__":
    main()
