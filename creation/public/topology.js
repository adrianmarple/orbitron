
class Vertex {
  constructor(coordinates) {
    this.ogCoords = coordinates
    this.plains = [currentPlain]
    this.edges = []
    this.index = verticies.length
    this.folds = {}
  }

  addLine(vector) {
    if (!vector.isVector) {
      vector = new Vector(...vector)
    }
    return addLine(this, vector).verticies[1]
  }

  remove() {
    removeVertex(this)
  }
  addPlain(plain) {
    if (this.ogCoords.isCoplanar(plain)) {
      this.plains.push(plain)
      if (!plains.includes(plain)) {
        addPlain(plain)
      }
    } else {
      console.error("Vertex not coplanar with plain", plain, this)
    }
  }
  
  commonPlain(vertex) {
    for (let plain of this.plains) {
      if (vertex.plains.includes(plain)) {
        return plain
      }
    }
    return null
  }
  getPlainThatContains(vector) {
    for (let plain of this.plains) {
      if (vector.isCoplanar(plain)) {
        return plain
      }
    }
    return null
  }

  edgeInDirection(direction) {
    direction = direction.normalize()
    for (let edge of this.edges) {
      if (edge.isDupe) continue

      let other = edge.otherVertex(this)
      let edgeDirection = other.ogCoords.sub(this.ogCoords).normalize()
      if (direction.equals(edgeDirection)) {
        return edge
      }
    }
    return null
  }
  leftmostEdge(direction) {
    let minAngle = 7
    let leftmost = null
    for (let edge of this.edges) {
      let a = edge.toVector(this).signedAngle(direction)
      if (!epsilonEquals(a, -Math.PI) && a < minAngle) {
        minAngle = a
        leftmost = edge
      }
    }
    return leftmost
  }
  getEdge(otherVertex) {
    for (let edge of this.edges) {
      if (edge.verticies.includes(otherVertex)) {
        return edge
      }
    }
  }
  nextEdge(edge, flip) {
    if (!this.normal) {
      this.setNormal() //Needed for complex multimiter case
    }
    let normal = this.normal
    let plain = edge.commonPlain()
    if (normal.dot(plain.normal) < 0) {
      flip = !flip
    }
    if (flip) {
      normal = normal.negate()
    } 
    let e = edge.toVector(this, true)
    let basis = new Basis(normal.negate())
    let minAngle = 4
    let bestEdge = edge
    for (let otherEdge of this.edges) {
      if (otherEdge == edge || otherEdge.isDupe) continue
      let e0 = otherEdge.toVector(this, true).negate()
      let angle = e.signedAngle(e0, basis)
      if (angle < minAngle) {
        minAngle = angle
        bestEdge = otherEdge
      }
    }
    return bestEdge
  }

  setNormal() {
    let normal = ZERO
    for (let edge of this.edges) {
      normal = normal.add(edge.toVector(this, true))
    }
    this.normal = normal.normalize()
  }

  fold(edge, isOutgoing) {
    if (!this.negations) {
      this.negations = { [this.plains[0].index]: 1 }
      for (let plain of this.plains) {
        let index = plain.index
        this.negations[index] = 1
        for (let edge of this.edges) {
          let d = plain.normal.dot(edge.toVector(this, true))
          if (!epsilonEquals(d, 0)) {
            this.negations[index] = Math.sign(d)
            break
          }
        }
        if (this.plains[0].normal.negate().equals(plain.normal)) {
          this.negations[index] = this.negations[this.plains[0].index] * -1
        }
      }
    }
    let name = this.subEdgeName(edge, isOutgoing)
    if (!this.folds[name]) {
      let fold = new Fold(this, edge, isOutgoing)
      this.folds[fold.edge0.index + "bottom1"] = fold
      this.folds[fold.edge0.index + "top1"] = fold
      this.folds[fold.edge1.index + "bottom2"] = fold
      this.folds[fold.edge1.index + "top2"] = fold
    }
    return this.folds[name]
  }

  negation(thing) {
    if (!thing.isPlain) { //Assume edge
      thing = thing.commonPlain()  
    }
    return this.negations[thing.index]
  }
  correctedNormal(thing) {
    if (!thing.isPlain) { //Assume edge
      thing = thing.commonPlain()  
    }
    let normal = thing.normal
    if (this.negations[thing.index] == -1) {
      normal = normal.negate()
    }
    return normal
  }

  subEdgeName(edge, isOutgoing, isBottom=IS_BOTTOM) {
    let negation = this.negation(edge)
    if (negation == -1) {
      isOutgoing = !isOutgoing
    }
    let type = isOutgoing ? 1 : 2
    let coverType = isBottom == (negation == 1) ? "bottom" : "top"
    return `${edge.index}${coverType}${type}`
  }
}

class Edge {
  constructor(vertex1, vertex2) {
    this.index = edges.length
    this.verticies = [vertex1, vertex2]
  }

  clone() {
    return new Edge(this.verticies[0], this.verticies[1])
  }

  delta() {
    return this.verticies[1].ogCoords.sub(this.verticies[0].ogCoords)
  }
  center() {
    return this.verticies[1].ogCoords.add(this.verticies[0].ogCoords).scale(0.5)
  }
  length() {
    return this.delta().length()
  }
  commonPlain() {
    for (let candidate of this.verticies[0].plains) {
      if (this.verticies[1].plains.includes(candidate)) {
        return candidate
      }
    }
    return null
  }
  commonVertex(edge) {
    edge = resolveEdge(edge)
    if (this.verticies[0] == edge.verticies[0] ||
        this.verticies[0] == edge.verticies[1]) {
      return this.verticies[0]
    }
    if (this.verticies[1] == edge.verticies[0] ||
        this.verticies[1] == edge.verticies[1]) {
      return this.verticies[1]
    }
    return null
  }
  toLine() {
    return new Line(
      this.verticies[0].ogCoords,
      this.delta(),
    )
  }
  
  remove() {
    removeEdge(this)
  }
  otherVertex(vertex) {
    let otherVertex = this.verticies[0]
    if (otherVertex.index === vertex.index) {
      otherVertex = this.verticies[1]
    }
    return otherVertex
  }
  toVector(fromVertex, useOogIfAvailable) {
    fromVertex = resolveVertex(fromVertex)
    let toVertex = this.otherVertex(fromVertex)
    let end, start
    if (useOogIfAvailable) {
      end = toVertex.oogCoords || toVertex.ogCoords
      start = fromVertex.oogCoords || fromVertex.ogCoords
    } else {
      end = toVertex.ogCoords
      start = fromVertex.ogCoords
    }
    return end.sub(start)
  }

  sharpestAngle(vertex) {
    let angle = Math.PI
    let e = this.toVector(vertex)
    for (let edge of vertex.edges) {
      if (edge == this) continue
      if (edge.isDupe) continue
      angle = Math.min(angle, edge.toVector(vertex).angleTo(e))
    }
    return angle
  }

  split(distance, roundToInteger) {
    return splitEdge(this, distance, roundToInteger)
  }
}

class Fold {
  constructor(vertex, edge, isOutgoing) {
    this.vertex = vertex
    let flip = vertex.negation(edge) == -1
    this.info = "" + vertex.edges.indexOf(edge) + isOutgoing + flip
    if (flip) {
      isOutgoing = !isOutgoing
    }
    if (isOutgoing) {
      this.edge0 = edge
      this.edge1 = vertex.nextEdge(edge, !flip)
    }
    else {
      this.edge1 = edge
      this.edge0 = vertex.nextEdge(edge, flip) // TODO flip if IS_BOTTOM (or something like that)
    }

    let n0 = this.vertex.correctedNormal(this.edge0)
    let n1 = this.vertex.correctedNormal(this.edge1)

    if (this.vertex.deadendPlain) { // Should only happen right now with zero-folds
      this.deadendNormal = this.vertex.deadendPlain.normal
    } else {
      this.deadendNormal = n0.sub(n1)
      if (this.deadendNormal.equals(ZERO)) {
        console.error("deadEndNormal is zero", vertex)
      }
    }
    this.dihedralAngle = n0.angleTo(n1)

    let crease = this.edge0.commonPlain().intersection(this.deadendPlain())
    let creaseReference = n0.cross(n1)
    if (creaseReference.equals(ZERO)) {
      // A flat seam. n0 x n1 vanishes, so it can't say which way along itself the crease runs,
      // and the direction is left at whatever the plain intersection happened to produce --
      // which mirrors the fold wall on about half of them. Orient it away from the corner
      // between the two edges instead. Collinear halves, i.e. an ordinary zero fold, sum to
      // zero here and are left exactly as they were.
      creaseReference = this.edge0.toVector(vertex, true).normalize()
          .add(this.edge1.toVector(vertex, true).normalize())
    }
    if (crease.direction.dot(creaseReference) < 0) {
      crease.direction = crease.direction.negate()
    }
    let aoi = this.edge0.toVector(vertex, true).angleTo(crease.direction)
    if (aoi < 0) aoi += Math.PI
    if (aoi > Math.PI) aoi -= Math.PI
    this.angleOfIncidence = Math.PI - aoi
    this.aoiComplement = Math.PI/2 - this.angleOfIncidence

    this.wall = {
      isFoldWall: true,
      vertex,
      dihedralAngle: this.dihedralAngle,
      angleOfIncidence: this.angleOfIncidence,
      aoiComplement: this.aoiComplement,
      left: { endVertex: this.edge0.otherVertex(vertex) },
      right: { endVertex: this.edge1.otherVertex(vertex) },
      extraLEDSupportOffset: 0,
    }
  }

  deadendPlain() { // Done this way so vertex coords can move
    return new Plain(this.vertex.oogCoords || this.vertex.ogCoords, this.deadendNormal)
  }

  getCoverInfo(edge, isOutgoing, R) {
    let plain = edge.commonPlain()
    let negation = this.vertex.negation(plain)
    let dihedralAngle = this.dihedralAngle * negation

    let plainTranslationValue = CHANNEL_DEPTH/2
    plainTranslationValue += IS_BOTTOM == (dihedralAngle < 0) ? 0 : TOTAL_THICKNESS
    plainTranslationValue *= IS_BOTTOM ? 1 : -1
    let line = new Line(this.vertex.ogCoords, edge.toVector(this.vertex))
      .translate(FORWARD.scale(plainTranslationValue))
    let deadendPlain = this.deadendPlain().rotateAndScale(R, PIXEL_DISTANCE)
    let aoiComplement = this.aoiComplement * negation *
        (isOutgoing ? 1:-1) * (plain == this.edge0.commonPlain() ? 1:-1)
    let angleOfIncidence = Math.PI/2 - aoiComplement
    let info = {
      deadendPlain,
      line,
      dihedralAngle,
      aoiComplement,
      angleOfIncidence,
      plainTranslationValue
    }
    return info
  }

  addFoldWallInfo(params) {
    let { edge, isOutgoing, wallLength, nearWallLength, farWallLength,
      lengthOffset, edgeLength, angle, isStrong,
      worldPlacementOperations } = params

    let negation = this.vertex.negation(edge)
    if (negation == -1) {
      isOutgoing = !isOutgoing
      worldPlacementOperations[2].angle = Math.PI
      lengthOffset *= -1
    }
    let side = this.wall[isOutgoing ? "left" : "right"]
    let coverType = IS_BOTTOM == (negation == 1) ? "bottom" : "top"
    side.miterAngle = angle
    side.edgeLength = edgeLength
    side.lengthOffset = -lengthOffset
    side[coverType + "Length"] = wallLength
    side[coverType + "LengthFar"] = farWallLength
    side[coverType + "LengthNear"] = nearWallLength
    side[coverType + "IsStrong"] = isStrong
    side.worldPlacementOperations = worldPlacementOperations
  }
}


function resolveVertex(vertex) {
  if (typeof(vertex) == "number") {
    return verticies[vertex]
  } else {
    return vertex
  }
}
function resolveEdge(edge) {
  if (typeof(edge) == "number") {
    return edges[edge]
  } else {
    return edge
  }
}

function addVertex(coordinates) {
  if (!coordinates.isVector) {
    coordinates = new Vector(...coordinates)
  }
  if (!coordinates.isValid()) return null

  for (let existingVertex of verticies) {
    if (existingVertex.ogCoords.equals(coordinates)) {
      return existingVertex
    }
  }
  let vertex = new Vertex(coordinates)
  verticies.push(vertex)
  return vertex
}

function addEdge(vertex1, vertex2) {
  vertex1 = resolveVertex(vertex1)
  vertex2 = resolveVertex(vertex2)
  if (!vertex1 || !vertex2) return null

  for (let existingEdge of edges) {
    if (existingEdge.verticies[0] == vertex1 && existingEdge.verticies[1] == vertex2) {
      return existingEdge
    }
    if (existingEdge.verticies[1] == vertex1 && existingEdge.verticies[0] == vertex2) {
      return existingEdge
    }
  }
  let edge = new Edge(vertex1, vertex2)
  edges.push(edge)
  vertex1.edges.push(edge)
  vertex2.edges.push(edge)
  return edge
}

function removeVertex(vertex) {
  if (!verticies || !vertex) return
  vertex = resolveVertex(vertex)
  remove(verticies, vertex)
  for (let edge of [...vertex.edges]) {
    removeEdge(edge)
  }
  resetInidices()
}
function removeEdge(edge) {
  if (!edges || edge == undefined || edge == null) return
  edge = resolveEdge(edge)
  remove(edges, edge)
  for (let vertex of edge.verticies) {
    remove(vertex.edges, edge)
    if (vertex.edges.length == 0) {
      remove(verticies, vertex)
    }
  }
  resetInidices()
}
function removeEdges(...edges) {
  edges = edges.map(e => resolveEdge(e))
  edges = edges.sort((a,b) => b.index-a.index)
  for (let e of edges) {
    removeEdge(e)
  }
}

function remove(array, element)  {
  let index = array.indexOf(element)
  if (index >= 0) {
    array.splice(index, 1)
  }
}

function addSquare(center, edgeLengths) {
  return addPolygon(4, center, edgeLengths)
}
function addDodecagon(center, edgeLengths) {
  return addPolygon(12, center, edgeLengths)
}
function addPolygon(sideCount, center, edgeLengths) {
  if (!center) {
    center = ZERO
  }
  if (!center.isVector) {
    center = new Vector(...center)
  }
  if (!edgeLengths) {
    edgeLengths = [1]
  }
  if (typeof edgeLengths == "number") {
    edgeLengths = [edgeLengths]
  }

  let newEdges = []
  let edgeVector = RIGHT
  let point = ZERO
  let points = []
  for (let i = 0; i < sideCount; i++) {
    edgeVector = edgeVector.normalize()
    point = point.addScaledVector(edgeVector, edgeLengths[i%edgeLengths.length])
    points.push(point)
    edgeVector = edgeVector.applyAxisAngle(BACKWARD, Math.PI*2 / sideCount)
  }

  let average = ZERO
  for (let point of points) {
    average = average.add(point)
  }
  average = average.divideScalar(points.length)
  center = center.sub(average)
  let previousVertex = addVertex(points.last().add(center))
  for (let point of points) {
    let vertex = addVertex(point.add(center))
    newEdges.push(addEdge(previousVertex, vertex))
    previousVertex = vertex
  }
  return newEdges
}

function addRhombus(edgeLength, center, angle) {
  angle = angle || Math.PI/2
  let rhombVerticies = []
  rhombVerticies.push(addVertex(center.add(new Vector(Math.cos(angle/2)*edgeLength, 0, 0))))
  rhombVerticies.push(addVertex(center.add(new Vector(0, -Math.sin(angle/2)*edgeLength, 0))))
  rhombVerticies.push(addVertex(center.add(new Vector(-Math.cos(angle/2)*edgeLength, 0, 0))))
  rhombVerticies.push(addVertex(center.add(new Vector(0, Math.sin(angle/2)*edgeLength, 0))))

  for (let i = 0; i < 4; i++) {
    addEdge(rhombVerticies[i], rhombVerticies[(i+1)%4])
  }
  return rhombVerticies
}

function extrudePolygon(startingEdge, sideCount, edgeLengths, negate) {
  startingEdge = resolveEdge(startingEdge)
  let newEdges = [startingEdge]
  let vertex = startingEdge.verticies[0]
  let edgeVector = vertex.ogCoords.sub(startingEdge.verticies[1].ogCoords)
  if (!edgeLengths) {
    edgeLengths = [edgeVector.length()]
  }
  if (!epsilonEquals(edgeLengths[0], edgeVector.length())) {
    console.error("First edge length must match extrusion edge.")
    return
  }
  if (negate) {
    edgeVector = edgeVector.negate()
    vertex = startingEdge.verticies[1]
  }
  for (let i = 1; i < sideCount; i++) {
    edgeVector = edgeVector.applyAxisAngle(BACKWARD, Math.PI*2 / sideCount)
    edgeVector = edgeVector.normalize()
    edgeVector = edgeVector.scale(edgeLengths[i%edgeLengths.length])
    newVertex = addVertex(vertex.ogCoords.add(edgeVector))
    newEdges.push(addEdge(vertex, newVertex))
    vertex = newVertex
  }
  return newEdges
}

function evenPermutations(coords) {
  return [
    coords,
    [coords[1], coords[2], coords[0]],
    [coords[2], coords[0], coords[1]],
  ]
}
function permutations(coords) {
  return [
    coords,
    [coords[1], coords[2], coords[0]],
    [coords[2], coords[0], coords[1]],
    [coords[2], coords[1], coords[0]],
    [coords[1], coords[0], coords[2]],
    [coords[0], coords[2], coords[1]],
  ]
}

function addPlusMinusVertex(coords) {
  for (let i0 = -1; i0 <= 1; i0 += 2) {
    for (let i1 = -1; i1 <= 1; i1 += 2) {
      for (let i2 = -1; i2 <= 1; i2 += 2) {
        addVertex(new Vector(i0 * coords[0], i1 * coords[1], i2 * coords[2]));
      }
    }
  }
}

// Builds the vertex/edge/plains structure for Platonic and Archimedean solids.
//
// baseVertices: array of [x, y, z] base coordinates before symmetry expansion.
//
// options.symmetry (default 'evenPerms+plusMinus'):
//   'evenPerms+plusMinus' — for each base vertex, generates all even permutations
//                           with all ± sign combinations (covers octahedron, cuboctahedron,
//                           rhombicosidodecahedron, great rhombicosidodecahedron, etc.)
//   'allPerms+plusMinus'  — all 6 permutations with all ± sign combinations
//   'raw'                 — adds each base vertex directly (for tetrahedron, etc.)
//
// options.edgeLength (default 1): final edge length after construction.
//
// options.bracketCapture: if provided, sets printPostProcessingFunction to generate
//   glass-capture bracket OpenSCAD code for each unique face type. Pass an options
//   object (or {} for defaults) — see setBracketCapturePostProcessing for parameters.
//
// Caller is responsible for edgeCleanup(), EulerianPath(), doubleEdges(), rotations,
// and any additional printPostProcessingFunction customization.
function buildArchimedean(baseVertices, { symmetry = 'evenPerms+plusMinus', edgeLength = 1} = {}) {
  NO_EMBOSSING = true

  if (symmetry === 'raw') {
    for (let v of baseVertices) addVertex(v)
  } else {
    let permFn = symmetry === 'allPerms+plusMinus' ? permutations : evenPermutations
    for (let v of baseVertices) {
      for (let perm of permFn(v)) {
        addPlusMinusVertex(perm)
      }
    }
  }

  // Scale so the minimum inter-vertex distance = 1
  let minDist = Infinity
  for (let i = 0; i < verticies.length; i++) {
    for (let j = i + 1; j < verticies.length; j++) {
      minDist = Math.min(minDist, verticies[i].ogCoords.distanceTo(verticies[j].ogCoords))
    }
  }
  scale(1 / minDist)

  // Connect all vertex pairs at unit distance (i.e. adjacent vertices)
  for (let i = 0; i < verticies.length; i++) {
    for (let j = i + 1; j < verticies.length; j++) {
      if (epsilonEquals(verticies[i].ogCoords.distanceTo(verticies[j].ogCoords), 1)) {
        addEdge(verticies[i], verticies[j])
      }
    }
  }

  scale(edgeLength)

  // Set vertex plains from edge midpoints (used for LED channel routing)
  for (let vertex of verticies) vertex.plains = []
  for (let edge of edges) {
    let v0 = edge.verticies[0]
    let v1 = edge.verticies[1]
    let center = v0.ogCoords.add(v1.ogCoords).scale(0.5)
    let plain = new Plain(center, center)
    v0.addPlain(plain)
    v1.addPlain(plain)
  }
}


function findEdgeFromCenter(center) {
  for (let edge of edges) {
    var edgeCenter = edge.verticies[0].ogCoords
        .add(edge.verticies[1].ogCoords)
        .multiplyScalar(0.5)
    if (vectorEquals(edgeCenter, center)) {
      return edge
    }
  }
  return null
}


function addLine(vertex, length, angle) {
  let vector = length
  if (typeof(length) == "number") {
    vector = fromMagAngle(length, angle)
  }
  vertex = resolveVertex(vertex)
  let coords = vertex.ogCoords.add(vector)
  let newVertex = addVertex(coords)
  return addEdge(vertex, newVertex)
}

function extendAtAngle(edge, angle, length, bendPlain, reverse) {
  angle = angle * Math.PI / 180
  let vertex = edge.verticies[reverse ? 0 : 1]
  let direction = edge.delta().normalize()
  if (reverse) {
    direction = direction.negate()
  }
  let plain = vertex.plains[0]
  let axis = plain.normal
  if (bendPlain) {
    axis = axis.cross(direction)
  }
  let newDelta = direction.applyAxisAngle(axis, angle).scale(length)
  let newVertex = addVertex(vertex.ogCoords.add(newDelta))

  let newPlain = plain
  if (bendPlain) {
    newPlain = new Plain(vertex.ogCoords, plain.normal.applyAxisAngle(axis, angle))
    vertex.plains.push(newPlain)
    plains.push(newPlain)
  }
  newVertex.plains = [newPlain]
  return addEdge(vertex, newVertex)
}

// Based on Futurologist's answer from https://math.stackexchange.com/questions/2228018/how-to-calculate-the-third-point-if-two-points-and-all-distances-between-the-poi
// Assumes z coordinate is always 0
function addTriangulation(v1, v2, a, b, basis) {
  v1 = resolveVertex(v1)
  v2 = resolveVertex(v2)

  if (!b) b = a
  if (!basis) basis = [RIGHT, UP, FORWARD]
  if (!basis[2]) basis[2] = basis[0].cross(basis[1])

  let A = v1.ogCoords
  let B = v2.ogCoords
  let c = A.distanceTo(B)
  let AtoB = B.sub(A)
  let s = (a+b+c)*(a+b-c)*(a-b+c)*(-a+b+c)
  if (s < 0) {
    console.error("Lengths inconsistent for triangulation", a,b,c)
    return null
  }
  s = Math.sqrt(s) / 4
  // let x = A.x + (c*c + b*b - a*a)/(2*c*c) * AtoB.x - 2*s*AtoB.y/(c*c)
  // let y = A.y + (c*c + b*b - a*a)/(2*c*c) * AtoB.y + 2*s*AtoB.x/(c*c)

  // let v = addVertex(new Vector(x,y,0))

  let d0 = (c*c + b*b - a*a)/(2*c*c) * AtoB.dot(basis[0]) - 2*s*AtoB.dot(basis[1])/(c*c)
  let d1 = (c*c + b*b - a*a)/(2*c*c) * AtoB.dot(basis[1]) + 2*s*AtoB.dot(basis[0])/(c*c)
  let v = addVertex(A.addScaledVector(basis[0], d0).addScaledVector(basis[1], d1))

  addEdge(v1,v)
  addEdge(v,v2)

  return v
}
// Assumes z coordinate is always 0
function addSquareulation(v1, v2, a, b) {
  v1 = resolveVertex(v1)
  v2 = resolveVertex(v2)

  let A = v1.ogCoords
  let B = v2.ogCoords
  let AtoB = B.sub(A)
  let c = AtoB.length()
  let b0 = AtoB.divideScalar(c)
  let b1 = FORWARD.cross(b0)
  let x = (c - b) / 2
  let theta = Math.acos(x/a)
  let y = Math.sin(theta) * a
  let C = A.addScaledVector(b0, x)
  C = C.addScaledVector(b1, y)
  let D = B.addScaledVector(b0, -x)
  D = D.addScaledVector(b1, y)

  v3 = addVertex(C)
  v4 = addVertex(D)
  addEdge(v1,v3)
  addEdge(v3,v4)
  addEdge(v4,v2)

  return [v3,v4]
}

function splitEdge(edge, distance, roundToInteger) {
  edge = resolveEdge(edge)

  let delta = edge.delta()
  if (distance < 0) {
    distance = delta.length() + distance
  }
  if (roundToInteger) {
    let offset = edgeOffset(edge.verticies[0], edge.verticies[1])
    if (ledAtVertex) {
      offset += 0.5
    }
    distance -= offset
    if (epsilonEquals(distance % 1, 0.5)) {
      if (edge.sharpestAngle(edge.verticies[0]) < edge.sharpestAngle(edge.verticies[1])) {
        distance = Math.ceil(distance)
      } else {
        distance = Math.floor(distance)
      }
    }
    distance = Math.round(distance)
    distance += offset
  }
  delta = delta.normalize()
  delta = delta.multiplyScalar(distance)
  let coords = edge.verticies[0].ogCoords.add(delta)
  let newVertex = addVertex(coords)
  newVertex.plains = [edge.commonPlain()]
  let v1 = edge.verticies[1]
  v1.edges.splice(v1.edges.indexOf(edge), 1)
  edge.verticies[1] = newVertex
  newVertex.edges.push(edge)
  addEdge(newVertex, v1)
  return newVertex
}

function resetInidices() {
  for (let i = 0; i < verticies.length; i++) {
    verticies[i].index = i
  }
  for (let i = 0; i < edges.length; i++) {
    edges[i].index = i
  }
}

function edgeCleanup(dontDoubleEdges) {
  // First check if there are any edges with two fold verticies so they can be split
  for (let edge of [...edges]) {
    if (edge.verticies[0].plains.length >= 2 && edge.verticies[1].plains.length >= 2) {
      edge.split(edge.length()/2, GAP_ALIGNED_SEAMS)
    }
  }

  for (let edge of [...edges]) {
    let maxLength = MAX_WALL_LENGTH
    // if (edge.verticies[0].plains.length == 2 || edge.verticies[1].plains.length == 2) {
    //   maxLength = MAX_FOLD_WALL_LENGTH
    // }
    let isDeadend0 = edge.verticies[0].edges.length == 1
    let isDeadend1 = edge.verticies[1].edges.length == 1
    let splitCount = edge.length() * PIXEL_DISTANCE / maxLength
    if (isDeadend0) {
      splitCount += 0.5
    }
    if (isDeadend1) {
      splitCount += 0.5
    }
    splitCount = Math.floor(splitCount)
    let denom = splitCount+1
    if (isDeadend0) {
      denom -= 0.5
    }
    if (isDeadend1) {
      denom -= 0.5
    }
    let newLength = edge.length() / denom
    let totalOffset = edge.length()
    for (let i = 0; i < splitCount; i++) {
      if (isDeadend1 && i == 0) {
        totalOffset -= newLength/2
      } else {
        totalOffset -= newLength
      }
      // Use total offset like this so rounding error doesn't accumulate
      edge.split(totalOffset, GAP_ALIGNED_SEAMS)
    }
  }


  if (!dontDoubleEdges) {
    let oddCount = 0
    for (let vertex of verticies) {
      if (vertex.edges.length % 2 == 1) {
        oddCount += 1
      }
    }
    if (oddCount != 0 && oddCount != 2) {
      doubleEdges() // logicially cannot have a simple Eulerian path so must double edges
    }
  }
}

function doubleEdges() {
  if (edges[0].dual) return // doubleEdges should be idempotent
  for (let edge of [...edges]) {
    var edgeCopy = edge.clone()
    for (let v of edge.verticies) {
      v.edges.push(edgeCopy)
    }
    edgeCopy.index = edges.length
    edgeCopy.isDupe = true
    edgeCopy.dual = edge
    edge.dual = edgeCopy
    edges.push(edgeCopy)
  }
}

async function addFromSVG(src) {
  imageUrl = src || imageUrl
  fullUrl = "http://localhost:8000/projects/" + imageUrl
  const text = await (await fetch(fullUrl)).text()
  const svg = new DOMParser().parseFromString(text, "image/svg+xml")
  coords = [0,0,0]
  let previousVertex = null
  for (let path of svg.querySelectorAll("path")) {
    path = path.getAttribute("d")
    for (let match of path.matchAll(/[MLHVlhv][\d\s\.]+/g)) {
      let edgeString = match[0]
      let commandChar = edgeString[0]
      numbers = edgeString.slice(1).split(" ").map(x => parseFloat(x))
      switch (commandChar) {
        case "M":
          coords[0] = numbers[0]
          coords[1] = -numbers[1]
          previousVertex = addVertex(coords)
          break
        case "L":
          coords[0] = numbers[0]
          coords[1] = -numbers[1]
          vert = addVertex(coords)
          addEdge(previousVertex, vert)
          previousVertex = vert
          break
        case "H":
          coords[0] = numbers[0]
          vert = addVertex(coords)
          addEdge(previousVertex, vert)
          previousVertex = vert
          break
        case "V":
          coords[1] = -numbers[0]
          vert = addVertex(coords)
          addEdge(previousVertex, vert)
          previousVertex = vert
          break
      }
    }
  }

  for (let vertex of verticies) {
    let v0 = vertex.ogCoords
    for (let edge1 of vertex.edges) {
      let e1 = v0.sub(edge1.otherVertex(vertex).ogCoords)
      for (let edge2 of vertex.edges) {
        if (edge1 == edge2) continue
        let e2 = v0.sub(edge2.otherVertex(vertex).ogCoords)
        if (!epsilonEquals(e1.signedAngle(e2), 0)) continue

        if (e2.length() < e1.length()) {
          let t = edge1
          edge1 = edge2
          edge2 = t
        }
        vertex1 = edge1.otherVertex(vertex)
        edge2.verticies.push(vertex1)
        vertex1.edges.push(edge2)
        remove(vertex.edges, edge2)
        remove(edge2.verticies, vertex)
      }
    }
  }
}

function vertexOrder(a,b) {
  return (a.ogCoords.y - b.ogCoords.y) * 1000000 + (a.ogCoords.x - b.ogCoords.x)
}
function integerize(startingThreshold) {
  if (startingThreshold == undefined) {
    startingThreshold = -1e6
  }
  let sortedVerticies = verticies.filter(v => v.ogCoords.y > startingThreshold).sort(vertexOrder)

  for (let v of sortedVerticies) {
    let lowerNeighbors = []
    for (let e of v.edges) {
      let v1 = e.otherVertex(v)
      if (sortedVerticies.indexOf(v1) < sortedVerticies.indexOf(v)) {
        lowerNeighbors.push(v1)
      }
    }

    let replacement = null
    if (lowerNeighbors.length == 0) {
      continue
    } else if (lowerNeighbors.length == 1) {
      let nCoords = lowerNeighbors[0].ogCoords
      let angle = v.ogCoords.sub(nCoords).signedAngle(RIGHT)
      let dist = Math.round(v.ogCoords.distanceTo(nCoords))
      let e = addLine(lowerNeighbors[0], dist, angle*180/Math.PI)
      replacement = e.otherVertex(lowerNeighbors[0])
    } else if (lowerNeighbors.length == 2) {
      let n0 = lowerNeighbors[0]
      let n1 = lowerNeighbors[1]
      let delta0 = n0.ogCoords.sub(v.ogCoords)
      let delta1 = n1.ogCoords.sub(v.ogCoords)
      if (delta0.signedAngle(RIGHT) < delta1.signedAngle(RIGHT)) {
        let t = n0
        n0 = n1
        n1 = t
      }
      let dist0 = Math.round(v.ogCoords.distanceTo(n0.ogCoords))
      let dist1 = Math.round(v.ogCoords.distanceTo(n1.ogCoords))
      let nDist = n0.ogCoords.distanceTo(n1.ogCoords)
      if (dist0 + dist1 < nDist) {
        dist0 += 1
        dist1 += 1
      }
      replacement = addTriangulation(n0, n1, dist1, dist0)
    } else {
      console.error(`Topology not suitable for integerization, vertex with ${lowerNeighbors.length} lower neighbors`, v)
      return
    }
    if (!!replacement && replacement != v) {
      removeVertex(replacement)
      v.ogCoords = replacement.ogCoords
    }
  }
}

let urlToPixels = {}
async function getPixels() {
  if (urlToPixels[imageUrl]) return urlToPixels[imageUrl]
  fullUrl = "http://localhost:8000/projects/" + imageUrl
  const pixels = await (await fetch(fullUrl)).json()
  urlToPixels[imageUrl] = pixels
  return pixels
}
async function addSquaresFromPixels(src) {
  imageUrl = src || imageUrl
  imageUrl = imageUrl.replace(".png", ".pixels")
  let pixels = await getPixels()

  for (let x = 0; x < pixels.shape[0]; x++) {
    for (let y = 0; y < pixels.shape[1]; y++) {
      let offset = x * pixels.stride[0] + y * pixels.stride[1]
      let r = pixels.data[offset]
      let a = pixels.data[offset + 3]
      if (r < 10 && a > 0) {
        addSquare([x,-y,0])
      }
    }
  }
  center()
}


// Assume z = 0 for now
// From https://en.wikipedia.org/wiki/Line%E2%80%93line_intersection
function edgeIntersection(edge1, edge2) {
  let epsilon = 1e-3
  let x1 = edge1.verticies[0].ogCoords.x
  let y1 = edge1.verticies[0].ogCoords.y
  let x2 = edge1.verticies[1].ogCoords.x
  let y2 = edge1.verticies[1].ogCoords.y
  let x3 = edge2.verticies[0].ogCoords.x
  let y3 = edge2.verticies[0].ogCoords.y
  let x4 = edge2.verticies[1].ogCoords.x
  let y4 = edge2.verticies[1].ogCoords.y

  let t = ((x1-x3)*(y3-y4) - (y1-y3)*(x3-x4)) / ((x1-x2)*(y3-y4) - (y1-y2)*(x3-x4))
  if (t < epsilon || t > 1-epsilon || isNaN(t)) return null
  let u = -((x1-x2)*(y1-y3) - (y1-y2)*(x1-x3)) / ((x1-x2)*(y3-y4) - (y1-y2)*(x3-x4))
  if (u < epsilon || u > 1-epsilon || isNaN(u)) return null

  return new Vector(x1 + t*(x2-x1), y1 + t*(y2-y1), 0)
}
function cleanupIntersectingEdges() {
  for (let i = 0; i < edges.length; i++) {
    let edge1 = edges[i]
    for (let j = i+1; j < edges.length; j++) {
      let edge2 = edges[j]
      let intersection = edgeIntersection(edge1, edge2)
      if (intersection) {
        splitEdge(edge1, edge1.verticies[0].ogCoords.distanceTo(intersection))
        splitEdge(edge2, edge2.verticies[0].ogCoords.distanceTo(intersection))
      }
    }
  }

}


function addPlain(plain) {
  plain.index = plains.length
  plains.push(plain)
}
function mergePlains(plain0, plain1) {
  if (plain0 == plain1) return
  if (!plain0.isCoplanar(plain1)) {
    console.error("Trying to merge non-coplanar plains", plain0, plain1)
    return
  }
  for (let vertex of verticies) {
    for (let i = 0; i < vertex.plains.length; i++) {
      if (vertex.plains[i] == plain1) {
        vertex.plains[i] = plain0
      }
    }
  }
  plains.remove(plain1)
  let indexMapping = {}
  for (let i = 0; i < plains.length; i++) {
    indexMapping[plains[i].index] = i
    plains[i].index = i
  }
  indexMapping[plain1.index] = plain0.index

}

function origami(foldPlain) {
  let newPlain, mirrorPlain

  let isSplit = epsilonEquals(currentPlain.normal.dot(foldPlain.normal), 0)
  if (isSplit) {
    newPlain = currentPlain.clone()
  } else {
    let mirrorPlainOffset = currentPlain.intersection(foldPlain).offset
    let mirrorPlainNormal = currentPlain.normal.orthoProj(foldPlain.normal)
    mirrorPlain = new Plain(mirrorPlainOffset, mirrorPlainNormal)
    newPlain = currentPlain.mirror(mirrorPlain)
  }

  addPlain(newPlain)
  // Add new verticies along edges that have been folded
  for (let edge of [...edges]) {
    if (edge.commonPlain() != currentPlain) continue
    if (edge.verticies[0].ogCoords.isCoplanar(foldPlain)) continue
    if (edge.verticies[1].ogCoords.isCoplanar(foldPlain)) continue
    
    if (edge.verticies[0].ogCoords.isAbovePlain(foldPlain) !=
        edge.verticies[1].ogCoords.isAbovePlain(foldPlain)) {

      let newVertexCoords = foldPlain.intersection(edge.toLine())
      let newVertex = addVertex(newVertexCoords)
      addEdge(newVertex, edge.verticies[0])
      addEdge(newVertex, edge.verticies[1])
      removeEdge(edge)
    }
  }
  for (let vertex of verticies) {
    if (!vertex.plains.includes(currentPlain)) continue

    if (vertex.ogCoords.isCoplanar(foldPlain)) {
      vertex.plains.push(newPlain)
    }
    else if (vertex.ogCoords.isAbovePlain(foldPlain)) {
      vertex.plains.remove(currentPlain)
      vertex.plains.push(newPlain)
      if (!isSplit) {
        vertex.ogCoords = vertex.ogCoords.mirror(mirrorPlain)
      }
    }
  }
  return newPlain
}

function zeroFoldAllEdges({ linearStartingVertex, edgesToNotFold=[], edgeOffsets={} } = {}) {
  edgeCleanup(true)

  plains.length = 0

  oneEdgeVertecies = []
  twoEdgeVertecies = []
  threePlusEdgeVertecies = []
  for (let vertex of verticies) {
    vertex.plains = []
    if (vertex.edges.length == 1) {
      oneEdgeVertecies.push(vertex)
    }
    else if (vertex.edges.length == 2) {
      twoEdgeVertecies.push(vertex)
    }
    else {
      threePlusEdgeVertecies.push(vertex)
      addSelfPlain(vertex)
    }
  }

  function addSelfPlain(vertex) {
    let e0 = vertex.edges[0].toVector(vertex)
    let e1 = vertex.edges[1].toVector(vertex)
    let v = vertex.ogCoords
    let normal = e0.cross(e1)
    if (normal.equals(ZERO)) { // e1 and e2 are colinear
      if (vertex.edges.length > 2) {
        normal = vertex.edges[0].toVector(vertex).cross(vertex.edges[2].toVector(vertex))
      } else {
        // Default to plain pointing away from origin (mainly used for Hamiltonian solids)
        // Then try up then forward
        let n_v = v.orthoProj(e0)
        let n_UP = UP.orthoProj(e0)
        let n_FORWARD = FORWARD.orthoProj(e0)
        if (!n_v.equals(ZERO)) {
          normal = n_v
        } else if (!n_UP.equals(ZERO)) {
          normal = n_UP
        } else {
          normal = n_FORWARD
        }
      }
    }
    if (normal.dot(FORWARD) < 0) {
      normal = normal.negate()
    }
    normal = normal.normalize()

    for (let i = 2; i < vertex.edges.length; i++) {
      let n2 = vertex.edges[0].toVector(vertex).cross(vertex.edges[i].toVector(vertex)).normalize()
      if (!n2.equals(ZERO) && !normal.plusMinusEquals(n2)) {
        console.error("vertex edges not coplanar", vertex, normal, n2)
      }
    }
    vertex.addPlain(new Plain(v, normal))
  }

  if (linearStartingVertex) {
    let vertex = resolveVertex(linearStartingVertex)
    addSelfPlain(vertex)
    twoEdgeVertecies.remove(vertex)
  }
  else if (threePlusEdgeVertecies.length == 0) {
    // Topology is line or circle. So just pick an arbitrary non-colinear 2 edge vertex and set its plain
    for (let vertex of twoEdgeVertecies) {
      if (!ZERO.equals(vertex.edges[0].toVector(vertex).cross(vertex.edges[1].toVector(vertex)))) {
        addSelfPlain(vertex)
        twoEdgeVertecies.remove(vertex)
        break
      }
    }
  }

  let INDEX = 0

  let c = 0
  while (twoEdgeVertecies.length > 0) {
    c++;
    if (c > 10000) break;
    let vertex = twoEdgeVertecies.shift()
    let v0 = vertex.edges[0].otherVertex(vertex)
    let v1 = vertex.edges[1].otherVertex(vertex)
    let e0 = v0.ogCoords.sub(vertex.ogCoords)
    let e1 = v1.ogCoords.sub(vertex.ogCoords)
    let normal = e0.cross(e1).normalize()
    if (v0.plains.length > 0 && v1.plains.length > 0) {
      let plain0 = v0.getPlainThatContains(vertex.ogCoords)
      let plain1 = v1.getPlainThatContains(vertex.ogCoords)
      vertex.addPlain(plain0.clone())
      if (!plain0.isCoplanar(plain1)) {
        vertex.addPlain(plain1.clone())
      }
      continue
    }
    if (v1.plains.length > 0) {
      let t = v0
      v0 = v1
      v1 = t
    }
    if (v0.plains.length > 0) {
      let plain0 = v0.getPlainThatContains(vertex.ogCoords)
      vertex.addPlain(plain0.clone())
      if (normal.equals(ZERO) || plain0.normal.plusMinusEquals(normal)) {
        continue
      }
      let mirror = new Plain(vertex.ogCoords, e0.normalize().sub(e1.normalize()))
      vertex.addPlain(plain0.mirror(mirror))
      if (twoEdgeVertecies.includes(v1)) {
        twoEdgeVertecies.remove(v1)
        twoEdgeVertecies.unshift(v1)
      }
      continue
    }

    twoEdgeVertecies.push(vertex)
  }

  for (let vertex of oneEdgeVertecies) {
    let v0 = vertex.edges[0].otherVertex(vertex)
    for (let plain of v0.plains) {
      if (vertex.ogCoords.isCoplanar(plain)) {
        vertex.addPlain(plain)
        break
      }
    }
  }

  let edgesToZeroFold = []
  edgesToNotFold = edgesToNotFold.map(resolveEdge)
  for (let edge of [...edges]) {
    let lengthThreshold = ZERO_FOLD_LENGTH_THRESHOLD
    if (edge.verticies[0].plains.length > 1 || edge.verticies[1].plains.length > 1) {
      lengthThreshold *= 2
    }
    
    if (edge.length() > lengthThreshold && !edgesToNotFold.includes(edge)) {
      // zeroFold(edge)
      edgesToZeroFold.push(edge)
      continue
    }
    
    for (let plain0 of edge.verticies[0].plains) {
      for (let plain1 of edge.verticies[1].plains) {
        if (plain0.isCoplanar(plain1)) {
          mergePlains(plain0, plain1)
          break
        }
      }
    }
  }
  for (let edge of edgesToZeroFold) {
    if (edgeOffsets[edge.index]) {
      zeroFold(edge, edgeOffsets[edge.index])
      continue
    }
    let shouldZeroFold = true
    for (let plain0 of edge.verticies[0].plains) {
      for (let plain1 of edge.verticies[1].plains) {
        if (plain0 == plain1) {
          shouldZeroFold = false
        }
      }
    }
    if (shouldZeroFold) {
      zeroFold(edge)
    }
  }

  for (let plain of plains) {
    if (plain.normal.dot(plain.offset.sub(CENTER)) < 0) {
      plain.normal = plain.normal.negate()
    }
  }
}
function zeroFold(edge, offset) {
  let plain0 = null
  let plain1 = null
  for (let p0 of edge.verticies[0].plains) {
    for (let p1 of edge.verticies[1].plains) {
      if (p0.isCoplanar(p1)) {
        plain0 = p0
        plain1 = p1
        break
      }
    }
  }
  if (plain0 == null) {
    console.log(edge)
    return
  }
  let newVertex
  if (offset) {
    newVertex = edge.split(offset)
  } else {
    newVertex = edge.split(edge.length()/2, GAP_ALIGNED_SEAMS)
  }

  let foldNormal = edge.verticies[0].ogCoords.sub(edge.verticies[1].ogCoords)
  newVertex.deadendPlain = new Plain(newVertex.ogCoords, foldNormal)
  newVertex.plains = []
  newVertex.addPlain(plain0)
  newVertex.addPlain(plain1)
}


// Seams a cover apart *at* an existing vertex rather than partway along an edge
function vertexZeroFold(vertex, groupA) {
  vertex = resolveVertex(vertex)
  groupA = groupA.map(neighbor => {
    neighbor = resolveVertex(neighbor)
    return vertex.edges.find(edge => !edge.isDupe && edge.otherVertex(vertex) == neighbor)
  })
  if (groupA.includes(undefined)) {
    console.error("vertexZeroFold given a neighbor that isn't adjacent", vertex)
    return
  }
  let groupB = vertex.edges.filter(edge => !edge.isDupe && !groupA.includes(edge))
  if (groupB.length == 0) {
    console.error("vertexZeroFold would leave one side empty", vertex)
    return
  }

  // The seam runs between the two groups, so its normal bisects them.
  let directionA = ZERO
  let directionB = ZERO
  for (let edge of groupA) {
    directionA = directionA.add(edge.toVector(vertex).normalize())
  }
  for (let edge of groupB) {
    directionB = directionB.add(edge.toVector(vertex).normalize())
  }
  let foldNormal = directionA.normalize().sub(directionB.normalize())
  vertex.deadendPlain = new Plain(vertex.ogCoords, foldNormal)

  // setNormal() sums the outgoing edges, which is useless when they're all coplanar,
  // so give nextEdge() a usable basis before Fold asks for one.
  if (!vertex.normal) {
    vertex.normal = vertex.plains[0].normal
  }

  let plainA = vertex.plains[0]
  let plainB = plainA.clone()
  addPlain(plainB)
  vertex.plains = [plainA, plainB]

  // Relabel everything reachable through groupB. Verticies that hold a plain other than
  // plainA are already seams of their own, so they get relabelled but not traversed through.
  let visited = [vertex]
  let frontier = groupB.map(edge => edge.otherVertex(vertex))
  for (let i = 0; i < 1000; i++) {
    if (frontier.length == 0) break
    let other = frontier.pop()
    if (visited.includes(other)) continue
    visited.push(other)
    if (!other.plains.includes(plainA)) continue
    let isInterior = other.plains.every(plain => plain == plainA)
    other.plains = other.plains.map(plain => plain == plainA ? plainB : plain)
    if (!isInterior) continue
    for (let edge of other.edges) {
      if (edge.isDupe) continue
      frontier.push(edge.otherVertex(other))
    }
  }
  return plainB
}
