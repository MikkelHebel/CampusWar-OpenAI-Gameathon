"""Render the three Sunlit building silhouettes and five crate tiers."""
import importlib.util
from pathlib import Path
import sys
import bpy

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("sunlit", Path(__file__).with_name("render-sunlit.py"))
sunlit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sunlit)

TIERS = [
    ("Common", "ab9e84", "685e58"),
    ("Uncommon", "97c890", "456d53"),
    ("Rare", "78bee7", "3c658b"),
    ("Epic", "ca9ee0", "755587"),
    ("Legendary", "ffda87", "a57737"),
]


def hospital(m):
    m.box(0, 0, 1.95, 1.36, 0, .10, "a4ad9f")
    m.box(0, .07, 1.8, 1.03, .10, .66, "e2d8c7")
    m.box(0, .26, .72, .69, .64, .97, "f0e5d0")
    m.box(0, -.49, .56, .31, .06, .52, "91b8bd")
    m.box(0, -.59, .70, .47, .51, .59, "88aab0")
    for x in [-.70, -.46, .46, .70]:
        m.box(x, -.447, .15, .04, .24, .51, "779ca8")
    for w, h in [(.51,.14),(.15,.49)]:
        m.rect(0, .25, w, h, .981, "d66163")


def silo(m):
    m.box(0, 0, 1.92, 1.37, 0, .12, "83898b")
    m.box(0, .06, 1.42, 1.12, .12, .44, "a3a9a4")
    m.box(0, .06, 1.23, .92, .43, .64, "485f69")
    for x in [-.39, 0, .39]:
        m.box(x, .06, .28, .82, .64, .73, "718891")
    m.box(-.74,.39,.27,.27,.12,1.06,"556d75")
    m.box(-.74,.39,.39,.38,1.05,1.19,"8caaa5")
    m.box(.57,-.34,.40,.35,.12,.51,"b0a58c")
    m.box(.57,-.52,.17,.024,.19,.37,"556667")
    for x in [-.51,-.29,-.07,.15,.37]:
        m.rect(x,-.62,.13,.11,.122,"deae6b")


def dress(m, rank, accent, trim):
    m.colors = [sunlit.blend(color, accent, .12 + rank*.065) for color in m.colors]
    m.box(0,0,2.17,1.69,-.16,-.045,trim)
    m.box(0,0,2.06,1.58,-.045,.006,accent)
    for i in range(rank + 1):
        m.box((i-rank/2)*.18,-.836,.111,.052,-.098,-.007,accent)
    for x,y in [(-.95,-.71),(.95,-.71),(-.95,.71),(.95,.71)][:rank]:
        m.box(x,y,.09,.09,.01,.19+rank*.055,trim)
        m.box(x,y,.135,.135,.19+rank*.055,.266+rank*.055,accent)


out = Path(sys.argv[-2])
out.mkdir(parents=True, exist_ok=True)
blend_file = sys.argv[-1]
material = bpy.data.materials.new("Tier paint")
material.use_nodes = True
nodes = material.node_tree.nodes
nodes.clear()
attribute = nodes.new("ShaderNodeVertexColor")
attribute.layer_name = "Paint"
emission = nodes.new("ShaderNodeEmission")
material.node_tree.links.new(attribute.outputs["Color"], emission.inputs["Color"])
material.node_tree.links.new(emission.outputs["Emission"], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
default = bpy.context.scene
for row, (tier, accent, trim) in enumerate(TIERS):
    for column, (name, generator) in enumerate([
        ("Factory", lambda mesh: sunlit.BUILDINGS["factory"](mesh, 0, 0)),
        ("Hospital", hospital), ("Missile Silo", silo),
    ]):
        scene = sunlit.render_scene(name + " | " + tier,(232,192))
        scene.render.film_transparent = True
        mesh = sunlit.Mesh(name + " | " + tier)
        generator(mesh)
        dress(mesh, row, accent, trim)
        mesh.make(scene, material)
        sunlit.camera(scene,(0,0,.43),.71,3.27)
        sunlit.render(scene,str(out / f"rarity-{row}-{column}.png"))
        scene.render.filepath = "//sunlit-renders/" + f"rarity-{row}-{column}.png"
bpy.context.window.scene = bpy.data.scenes["Factory | Common"]
bpy.data.scenes.remove(default)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=blend_file,compress=True)
