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

  translateAll(new Vector(-4,4,4))

  scale(0.75)

  rotateZAll(-Math.PI*3/4)
  rotateXAll(Math.atan(1/Math.sqrt(2)))

  console.log(verticies[0].ogCoords)


  zeroFoldAllEdges()
  EulerianPath(0)
  center()
}