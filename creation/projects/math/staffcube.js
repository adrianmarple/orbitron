// v1.0.1
module.exports = async () => {
  ZERO_FOLD_LENGTH_THRESHOLD = 2.9
  MAX_SLOT_SEGMENT_LENGTH = 25

  await addFromSVG("math/Staff wedge.svg")
  addVertex([4, -12, 0]).addLine([0,0,-4]).addLine([0,0,-4]).addLine([0,12,0])
  addVertex([12, -12, 0]).addLine([0,0,-8]).addLine([0,8,0]).addLine([0,0,4])

  for (let v of verticies) {
    v.ogCoords.x = -v.ogCoords.x
  }

  for (let permutation of ["yzx", "zxy"]) {
    for (let edge of [...edges]) {
      let newV0 = addVertex(edge.verticies[0].ogCoords.swizzle(permutation))
      let newV1 = addVertex(edge.verticies[1].ogCoords.swizzle(permutation))
      addEdge(newV0, newV1)
    }
  }

  translateAll(new Vector(4,4,4))

  scale(0.75)

  rotateZAll(-Math.PI*3/4)
  rotateXAll(Math.atan(1/Math.sqrt(2)))

  console.log(verticies[1].ogCoords.angleTo(DOWN))
  console.log(verticies[18].ogCoords.angleTo(DOWN))
  console.log(verticies[31].ogCoords.angleTo(DOWN))

  printPostProcessingFunction = printInfo => {
    let connectors = ["3b", "4b", "7t"]
    let indicies = []
    for (let print of printInfo.prints) {
      if (connectors.includes(print.suffix)) {
        indicies.push(printInfo.prints.indexOf(print))
      }
    }
    h = 10
    for (let index of indicies) {
      let print = printInfo.prints[index]
      let plainVerticies = verticies.filter(v => v.plains.includes(print.plain))
      let centroid = ZERO
      for (let v of plainVerticies) {
        centroid = centroid.add(v.ogCoords)
      }
      centroid = centroid.scale(1 / plainVerticies.length)
      let junctions = plainVerticies.filter(v => v.edges.filter(e => !e.isDupe).length >= 3)
      let candidates = junctions.length > 0 ? junctions : plainVerticies
      let hub = candidates[0]
      for (let v of candidates) {
        if (v.ogCoords.distanceTo(centroid) < hub.ogCoords.distanceTo(centroid)) {
          hub = v
        }
      }
      let local = print.toLocal(hub.ogCoords)

      delete print.operations
      print.components[0].components[1].void = true // Remove extra channel
      printInfo.prints[index] = {
        type: "difference",
        suffix: print.suffix,
        operations: print.operations,
        components: [
          {
            type: "union",
            operations: [{
              type: "mirror",
              normal: [0,0,1],
            }],
            components: [
              print,
              {
                position: [local.x, local.y, 0-h],
                code: `
                cylinder(h=${h}, r=6, $fn=64);`
              },
            ]
          },
          {
            position: [local.x, local.y, -3],
            code: `
            cylinder(h=${h+10}, r=4.6, $fn=64);`
          },
        ]
      }
    }

  }

  zeroFoldAllEdges()
  EulerianPath(0)
  center()
}