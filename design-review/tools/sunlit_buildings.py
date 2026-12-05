"""Reusable Sunlit Quad building models in local tile coordinates.

The camera looks toward the front facade from negative Y. All geometry starts
at ground level and takes its world position and uniform scale from the caller.
"""

import math


LIMESTONE = "ddc6a0"
PALE_STONE = "eee0b9"
MORTAR = "b69c7e"
BRICK = "bd775d"
TERRACOTTA = "b76749"
ROOF_RED = "995243"
ROOF_TEAL = "608381"
GLASS = "749ca2"
GLASS_LIGHT = "b8d5cc"
DARK = "40535a"
GROUND = "a7ad85"
STEEL = "9baca6"


class Building:
    """Scale model-local coordinates before adding them to the terrain mesh."""

    def __init__(self, mesh, x, y, scale):
        self.mesh = mesh
        self.x = x
        self.y = y
        self.scale = scale

    def box(self, x, y, w, d, bottom, top, paint, shade=.77):
        s = self.scale
        self.mesh.box(self.x + x*s, self.y + y*s, w*s, d*s, bottom*s, top*s, paint, shade)

    def rect(self, x, y, w, d, z, paint):
        s = self.scale
        self.mesh.rect(self.x + x*s, self.y + y*s, w*s, d*s, z*s, paint)

    def face(self, points, paint):
        s = self.scale
        self.mesh.face([(self.x + x*s, self.y + y*s, z*s) for x, y, z in points], paint)

    def platform(self, paint=GROUND):
        self.box(0, 0, 2.02, 1.53, 0, .055, paint)
        self.box(0, 0, 1.91, 1.42, .055, .072, paint)

    def opening(self, x, front, w, bottom, height, paint=GLASS, trim=LIMESTONE, split=True):
        self.box(x, front, w+.045, .028, bottom-.022, bottom+height+.023, trim)
        self.box(x, front-.018, w, .014, bottom, bottom+height, paint)
        if split:
            self.box(x, front-.027, .017, .014, bottom, bottom+height, trim)
            self.box(x-w*.24, front-.027, w*.29, .010, bottom+height*.73, bottom+height*.85, GLASS_LIGHT)

    def gable(self, x, y, w, depth, bottom, rise, color):
        for step in range(8):
            level = bottom+rise*step/8
            plank = w*(1-step*.116)
            self.box(x, y, plank, depth, level, level+rise/8, color)
        self.box(x, y, w*.12, depth+.022, bottom+rise, bottom+rise+.035, PALE_STONE)

    def octagon(self, x, y, radius, bottom, top, top_color, side_color=None):
        corners = [
            (x + radius*math.cos(math.tau*(k+.5)/8), y + radius*math.sin(math.tau*(k+.5)/8))
            for k in range(8)
        ]
        self.face([(*p, top) for p in corners], top_color)
        if side_color is None:
            side_color = top_color
        for index, point in enumerate(corners):
            next_point = corners[(index+1) % len(corners)]
            self.face([(*point, bottom), (*next_point, bottom), (*next_point, top), (*point, top)], side_color)

    def planter(self, x, y):
        self.box(x, y, .19, .18, .07, .16, TERRACOTTA)
        self.box(x, y, .18, .16, .15, .23, "7b9455")
        self.box(x-.026, y+.035, .10, .10, .22, .30, "92a368")


def townhouse(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform()
    b.box(0, -.47, 1.58, .45, .074, .093, "c4aa81")
    for center, roof, walls, height in [
        (-.54, ROOF_RED, BRICK, .76), (0, "a57450", "d89872", .88), (.54, ROOF_TEAL, "cda37d", .72)
    ]:
        b.box(center, .05, .53, .78, .08, height, walls)
        b.box(center, .05, .56, .82, .10, .18, MORTAR)
        b.box(center, .05, .56, .82, height-.05, height, LIMESTONE)
        b.gable(center, .05, .61, .91, height, .25, roof)
        b.box(center+.13, .23, .10, .12, height+.05, height+.29, TERRACOTTA)
        b.box(center+.13, .23, .128, .143, height+.29, height+.323, PALE_STONE)
        b.opening(center-.11, -.348, .113, .235, .18, DARK, LIMESTONE, False)
        b.opening(center+.116, -.349, .122, .32, .132)
        b.opening(center, -.349, .23, height-.31, .169)
        b.box(center, -.381, .28, .09, height-.325, height-.285, TERRACOTTA)
        b.box(center-.11, -.405, .17, .12, .093, .137, PALE_STONE)
    for px in [-.87, .87]:
        b.planter(px, -.51)


def campus_hall(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform("a4ad83")
    b.box(0, .12, 1.73, .85, .075, .64, BRICK)
    b.box(0, .12, 1.80, .91, .60, .68, LIMESTONE)
    b.box(0, .12, 1.74, .84, .68, .75, ROOF_TEAL)
    b.box(0, .02, .66, .79, .075, 1.03, LIMESTONE)
    b.box(0, -.04, .75, .86, .96, 1.06, PALE_STONE)
    b.gable(0, .02, .79, .91, 1.05, .235, ROOF_TEAL)
    b.box(0, .12, .10, .09, 1.26, 1.42, TERRACOTTA)
    for px in [-.70, -.47, .47, .70]:
        b.opening(px, -.315, .113, .27, .21, GLASS, PALE_STONE)
    b.opening(0, -.388, .30, .12, .42, DARK, PALE_STONE)
    b.opening(0, -.391, .16, .67, .19, GLASS, PALE_STONE)
    for px in [-.27,.27]:
        b.box(px, -.434, .076, .077, .13, .62, PALE_STONE)
        b.box(px, -.434, .114, .106, .58, .63, LIMESTONE)
    b.box(0, -.424, .63, .19, .622, .68, PALE_STONE)
    for width, py, top in [(.58, -.61, .106), (.52, -.552, .143), (.46, -.492, .169)]:
        b.box(0, py, width, .16, .072, top, LIMESTONE)
    for px in [-.79, .79]:
        b.planter(px, -.53)


def rail_depot(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform("aa9680")
    b.box(0, .17, 1.40, .68, .075, .55, "ceaa77")
    b.box(0, .17, 1.41, .70, .13, .20, BRICK)
    b.box(0, .17, 1.55, .77, .52, .61, ROOF_RED)
    for step in range(6):
        level = .61+step*.042
        b.box(0, .17, 1.52, .76-step*.114, level, level+.042, TERRACOTTA)
    b.box(0, -.252, 1.54, .31, .455, .51, ROOF_TEAL)
    for px in [-.66, -.22, .22, .66]:
        b.box(px, -.38, .048, .052, .105, .47, "806858")
    b.opening(-.38, -.177, .19, .26, .159, GLASS, PALE_STONE)
    b.opening(0, -.178, .22, .13, .28, DARK, LIMESTONE)
    b.opening(.38, -.177, .19, .26, .159, GLASS, PALE_STONE)
    b.box(0, -.29, 1.77, .25, .074, .11, PALE_STONE)
    b.rect(0, -.556, 2.00, .34, .078, "877b6d")
    for k in range(12):
        b.box(-.91+k*.165, -.553, .060, .33, .078, .109, "7b5b49")
    for py in [-.646, -.465]:
        b.box(0, py, 2.01, .042, .104, .132, STEEL)
    b.box(.56, -.55, .61, .22, .135, .237, DARK)
    b.box(.54, -.55, .51, .22, .237, .388, "b76d54")
    b.box(.70, -.55, .20, .228, .388, .489, ROOF_TEAL)
    b.box(.69, -.55, .066, .08, .487, .556, BRICK)
    b.box(.32, -.55, .09, .20, .366, .404, LIMESTONE)


def factory(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform("a3977c")
    b.box(0, 0, 1.70, 1.10, .075, .62, BRICK)
    b.box(0, 0, 1.76, 1.13, .085, .19, MORTAR)
    b.box(0, -.565, 1.77, .09, .52, .575, LIMESTONE)
    for rx in [-.56, 0, .56]:
        for step in range(6):
            px = rx-.229+step*.083
            high = .68+step*.065
            roof_paint = "988a76" if step % 2 == 0 else "9e907c"
            b.box(px, 0, .083, 1.115, .62, high, roof_paint)
        b.box(rx+.243, .018, .037, 1.04, .77, .985, GLASS)
        for rib in [-.35, 0, .35]:
            b.box(rx+.266, rib, .022, .042, .77, .984, LIMESTONE)
        b.box(rx+.215, 0, .11, 1.15, .985, 1.02, DARK)
    for center, height in [(.54, 1.34), (.78, 1.10)]:
        b.box(center, .41, .177, .18, .64, height, TERRACOTTA)
        b.box(center, .41, .217, .213, height-.10, height+.014, MORTAR)
        b.rect(center, .41, .127, .122, height+.017, DARK)
    b.opening(-.60, -.561, .273, .19, .28, GLASS, PALE_STONE)
    b.opening(-.23, -.561, .273, .19, .28, GLASS, PALE_STONE)
    b.opening(.42, -.561, .49, .078, .37, DARK, MORTAR, False)
    for z in [.145, .206, .267, .328, .389]:
        b.box(.42, -.594, .47, .018, z, z+.017, STEEL)
    for px in [-.89, -.76]:
        b.box(px, -.62, .092, .14, .073, .23, "b78853")


def observatory(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform("a8b191")
    b.octagon(0, .04, .81, .075, .18, MORTAR, "a9957b")
    b.octagon(0, .04, .70, .18, .64, PALE_STONE, LIMESTONE)
    b.octagon(0, .04, .755, .60, .69, STEEL, ROOF_TEAL)
    for ring, radius in enumerate([.72, .66, .57, .43, .24]):
        base = .69+ring*.105
        b.octagon(0, .04, radius, base, base+.105, "acbdb3", "819d91")
    b.box(0, -.09, .154, .51, 1.03, 1.18, DARK)
    b.box(0, .129, .15, .26, 1.154, 1.24, ROOF_TEAL)
    b.box(0, .231, .177, .104, 1.16, 1.26, GLASS_LIGHT)
    b.opening(0, -.61, .24, .17, .31, DARK, PALE_STONE)
    b.box(0, -.676, .31, .16, .074, .156, LIMESTONE)
    for px in [-.37, .37]:
        b.box(px, -.488, .116, .036, .34, .49, GLASS)
    b.planter(-.77, -.45)
    b.planter(.77, -.45)


def fort(mesh, x, y, scale=1):
    b = Building(mesh, x, y, scale)
    b.platform("a3a985")
    stone = "b7a484"
    trim = "cfc3a0"
    b.box(0, 0, 1.48, 1.24, .072, .17, MORTAR)
    b.box(0, 0, 1.25, .97, .17, .183, "c0aa79")
    for py in [-.52, .52]:
        b.box(0, py, 1.39, .19, .16, .52, stone)
        b.box(0, py, 1.40, .20, .49, .55, trim)
        for px in [-.49, -.25, 0, .25, .49]:
            b.box(px, py, .12, .20, .55, .65, trim)
    for px in [-.67, .67]:
        b.box(px, 0, .18, .93, .16, .52, stone)
        b.box(px, 0, .20, .93, .49, .55, trim)
        for py in [-.26, 0, .26]:
            b.box(px, py, .20, .12, .55, .65, trim)
    for px in [-.71, .71]:
        for py in [-.51, .51]:
            b.box(px, py, .28, .30, .15, .78, stone)
            b.box(px, py, .34, .36, .72, .80, trim)
            for dx in [-.098, .098]:
                for dy in [-.112, .112]:
                    b.box(px+dx, py+dy, .101, .102, .80, .91, trim)
    b.box(0, .11, .52, .41, .18, .60, "bb9e76")
    b.gable(0, .11, .59, .48, .59, .22, ROOF_RED)
    b.opening(0, -.627, .26, .145, .30, "725444", PALE_STONE, False)
    b.box(-.59, .46, .028, .026, .77, 1.16, "806b53")
    b.box(-.47, .46, .24, .030, 1.01, 1.15, "c77d48")


BUILDINGS = {
    "townhouse": townhouse,
    "campus-hall": campus_hall,
    "rail-depot": rail_depot,
    "factory": factory,
    "observatory": observatory,
    "fort": fort,
}
