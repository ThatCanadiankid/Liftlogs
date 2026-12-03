/*
 * Lift Log female body map. LLFemale.reshape(svg) turns the body map the library drew (one <svg> holding the
 * front and back views) into the female figure, in place. Plain browser JS, loaded after the library.
 *
 * The shapes are the body-muscles library's (vendor/body-muscles.umd.min.js, Apache-2.0, see
 * vendor/body-muscles.LICENSE and NOTICE). MODIFICATION NOTICE: this file derives the female figure from
 * them by transforming the library's path coordinates (narrower shoulders, waist and arms, wider hips, a
 * rounded chest and glutes), redraws the front hair cap and face (a rounded hairline, a jaw that narrows to a
 * single chin point) and adds a hair bun. Adapted from the Muscle Map page's figures.js. The library file
 * itself is unchanged.
 *
 * Only path coordinates change: every path keeps its classes and styles, so the muscle mapping, the split
 * regions and the colouring in app.js work the same on both bodies. Call it after splitRegions().
 */
(function (global) {
  'use strict';

  var PAIR = /(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)/g;
  var ARM_REGIONS = [
    'biceps',
    'elbow',
    'forearm',
    'hand',
    'triceps-long',
    'triceps-lateral',
    'forearm-flexors',
    'forearm-extensors',
    'hand-back'
  ];

  function r3(v) {
    return Math.round(v * 1000) / 1000;
  }
  function bbox(d) {
    var b = [Infinity, Infinity, -Infinity, -Infinity],
      m;
    PAIR.lastIndex = 0;
    while ((m = PAIR.exec(d))) {
      var x = +m[1],
        y = +m[2];
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    }
    return b;
  }
  function mapPath(d, fn) {
    return d.replace(PAIR, function (_, x, y) {
      var p = fn(+x, +y);
      return r3(p[0]) + ',' + r3(p[1]);
    });
  }
  function shapesOf(d) {
    return d
      .split(/(?=M\s)/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }
  function table(rows) {
    return function (y) {
      if (y <= rows[0][0]) return rows[0][1];
      for (var i = 1; i < rows.length; i++) {
        if (y <= rows[i][0]) {
          var a = rows[i - 1],
            b = rows[i];
          return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]);
        }
      }
      return rows[rows.length - 1][1];
    };
  }

  // Width of the figure relative to the male one, by height (library units, 0 = top of head).
  var FEMALE = {
    width: table([
      [0, 0.95],
      [12, 0.95],
      [14.5, 0.9],
      [17, 0.89],
      [24, 0.89],
      [29, 0.84],
      [33, 0.85],
      [38, 0.97],
      [42, 1.05],
      [46, 1.075],
      [51, 1.05],
      [58, 1.0],
      [68, 0.98],
      [80, 0.96],
      [94, 0.95]
    ]),
    pivot: [9.4, 19.5], // shoulder joint, offset from the centre line
    armK: 0.88, // arm thickness
    armTilt: 0.055, // radians the arms swing out to clear the wider hips
    // local rounding [offset from centre, y, radius, strength], applied to both sides
    lens: { FRONT: [[4.7, 23.6, 4.5, 0.3]], BACK: [[4.5, 46.5, 5.4, 0.08]] }
  };

  // Smooth closed path through points [dx, y, corner?] (dx from the centre line), Catmull-Rom style.
  function smoothPath(cx, pts) {
    var n = pts.length;
    function P(i) {
      var p = pts[((i % n) + n) % n];
      return [cx + p[0], p[1], p[2]];
    }
    var d = 'M ' + r3(P(0)[0]) + ',' + r3(P(0)[1]);
    for (var i = 0; i < n; i++) {
      var p0 = P(i - 1),
        p1 = P(i),
        p2 = P(i + 1),
        p3 = P(i + 2);
      var k1 = p1[2] === 'c' ? 0 : 1 / 6,
        k2 = p2[2] === 'c' ? 0 : 1 / 6;
      d +=
        ' C ' +
        r3(p1[0] + (p2[0] - p0[0]) * k1) +
        ',' +
        r3(p1[1] + (p2[1] - p0[1]) * k1) +
        ' ' +
        r3(p2[0] - (p3[0] - p1[0]) * k2) +
        ',' +
        r3(p2[1] - (p3[1] - p1[1]) * k2) +
        ' ' +
        r3(p2[0]) +
        ',' +
        r3(p2[1]);
    }
    return d + ' Z';
  }
  // Right half from top centre to bottom centre -> full symmetric loop.
  function symLoop(half) {
    var back = half
      .slice(1, -1)
      .map(function (p) {
        return p[2] ? [-p[0], p[1], p[2]] : [-p[0], p[1]];
      })
      .reverse();
    return half.concat(back);
  }
  // Polygon through points [dx, y, radius?] with slightly rounded corners, like the library's shapes.
  function roundPoly(cx, pts, r) {
    var n = pts.length,
      d = '';
    function P(i) {
      var p = pts[((i % n) + n) % n];
      return [cx + p[0], p[1], p[2]];
    }
    function toward(p, q, rr) {
      var L = Math.hypot(q[0] - p[0], q[1] - p[1]),
        t = Math.min(rr / L, 0.5);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    }
    for (var i = 0; i < n; i++) {
      var p = P(i),
        rr = typeof p[2] === 'number' ? p[2] : r;
      var a = toward(p, P(i - 1), rr),
        b = toward(p, P(i + 1), rr);
      d +=
        (i ? ' L ' : 'M ') +
        r3(a[0]) +
        ',' +
        r3(a[1]) +
        ' Q ' +
        r3(p[0]) +
        ',' +
        r3(p[1]) +
        ' ' +
        r3(b[0]) +
        ',' +
        r3(b[1]);
    }
    return d + ' Z';
  }
  // Front head in female coordinates: a rounded hair cap and a face whose jaw narrows to one chin point.
  var HEAD = {
    head: function (cx) {
      return smoothPath(cx, [
        [-4.25, 7.6, 'c'],
        [-4.55, 4.8],
        [-4.1, 1.9],
        [-2.4, 0.2],
        [0, -0.25],
        [2.4, 0.2],
        [4.1, 1.9],
        [4.55, 4.8],
        [4.25, 7.6, 'c'],
        [3.75, 7.35, 'c'],
        [3.6, 5.3],
        [2.8, 3.55],
        [1.4, 3.05],
        [0, 2.95],
        [-1.4, 3.05],
        [-2.8, 3.55],
        [-3.6, 5.3],
        [-3.75, 7.35, 'c']
      ]);
    },
    face: function (cx) {
      return roundPoly(
        cx,
        symLoop([
          [0, 3.3],
          [1.45, 3.4],
          [2.35, 3.7],
          [3.05, 4.4],
          [3.35, 5.4],
          [3.45, 7.4],
          [3.95, 7.6],
          [4.15, 7.9],
          [4.05, 8.65],
          [3.4, 9.3],
          [2.75, 10.9],
          [0, 13.05, 0.3]
        ]),
        0.4
      );
    }
  };
  function ellipsePath(cx, cy, rx, ry) {
    return (
      'M ' +
      r3(cx - rx) +
      ',' +
      r3(cy) +
      ' A ' +
      rx +
      ' ' +
      ry +
      ' 0 1 1 ' +
      r3(cx + rx) +
      ',' +
      r3(cy) +
      ' A ' +
      rx +
      ' ' +
      ry +
      ' 0 1 1 ' +
      r3(cx - rx) +
      ',' +
      r3(cy) +
      ' Z'
    );
  }

  var cache = null;
  // Per view: centre line and hand positions, the torso and arm transforms, and a lookup from each library
  // shape (one "M ..." piece of a region path) to its female version.
  function build() {
    var DEFS = global.BodyMuscles && global.BodyMuscles.MUSCLE_DEFS;
    if (!DEFS) return null;
    var centre = function (id) {
      var b = bbox(DEFS[id].path);
      return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    };
    var views = {},
      out = { shapes: {}, whole: {}, cx: {} };
    [
      ['FRONT', 'head', 'hand'],
      ['BACK', 'head-back', 'hand-back']
    ].forEach(function (v) {
      var cx = centre(v[1])[0],
        hands = {};
      ['left', 'right'].forEach(function (s) {
        var c = centre(v[2] + '-' + s);
        hands[c[0] >= cx ? 1 : -1] = c;
      });
      var W = FEMALE.width;
      var torso = function (x, y) {
        var X = cx + (x - cx) * W(y),
          Y = y;
        FEMALE.lens[v[0]].forEach(function (L) {
          [-1, 1].forEach(function (s) {
            var c0 = cx + s * L[0] * W(L[1]),
              dx = X - c0,
              dy = Y - L[1],
              r = Math.hypot(dx, dy);
            if (r < L[2]) {
              var t = 1 - (r / L[2]) * (r / L[2]),
                k = L[3] * t * t;
              X += dx * k;
              Y += dy * k;
            }
          });
        });
        return [X, Y];
      };
      var arm = function (sgn) {
        var P = [cx + sgn * FEMALE.pivot[0], FEMALE.pivot[1]],
          P2 = [cx + sgn * FEMALE.pivot[0] * W(P[1]), P[1]];
        var H = hands[sgn],
          ax = H[0] - P[0],
          ay = H[1] - P[1],
          L = Math.hypot(ax, ay);
        ax /= L;
        ay /= L;
        var nx = -ay,
          ny = ax,
          phi = -sgn * FEMALE.armTilt,
          cs = Math.cos(phi),
          sn = Math.sin(phi);
        return function (x, y) {
          var dx = x - P[0],
            dy = y - P[1];
          var u = dx * ax + dy * ay,
            w = (dx * nx + dy * ny) * FEMALE.armK;
          var qx = u * ax + w * nx,
            qy = u * ay + w * ny;
          return [P2[0] + qx * cs - qy * sn, P2[1] + qx * sn + qy * cs];
        };
      };
      views[v[0]] = { cx: cx, torso: torso, arm: { '-1': arm(-1), 1: arm(1) } };
      out.cx[v[0]] = cx;
    });
    Object.keys(DEFS).forEach(function (id) {
      var def = DEFS[id],
        V = views[def.view];
      if (!V) return;
      if (HEAD[id]) {
        out.whole[def.path.trim()] = { d: HEAD[id](V.cx), head: id === 'head' };
        return;
      }
      var region = id.replace(/-(left|right)$/, ''),
        isArm = ARM_REGIONS.indexOf(region) >= 0;
      shapesOf(def.path).forEach(function (shape) {
        var b = bbox(shape),
          sgn = (b[0] + b[2]) / 2 >= V.cx ? 1 : -1;
        out.shapes[shape] = mapPath(shape, isArm ? V.arm[sgn] : V.torso);
      });
    });
    return out;
  }

  var NS = 'http://www.w3.org/2000/svg';
  function reshape(svg) {
    if (!svg) return false;
    cache = cache || build();
    if (!cache) return false;
    var paths = [].slice.call(svg.querySelectorAll('path')),
      heads = [];
    paths.forEach(function (p) {
      var d = (p.getAttribute('d') || '').trim(),
        w = cache.whole[d];
      if (w) {
        if (w.head) heads.push(p);
        return p.setAttribute('d', w.d);
      }
      var parts = shapesOf(d);
      if (
        parts.length &&
        parts.every(function (s) {
          return cache.shapes[s];
        })
      )
        p.setAttribute(
          'd',
          parts
            .map(function (s) {
              return cache.shapes[s];
            })
            .join(' ')
        );
    });
    // A hair bun on top of each head, drawn like the head: behind it in the silhouette, then as a region.
    var bg = paths.filter(function (p) {
      return (p.getAttribute('style') || '').indexOf('bm-background-fill') >= 0;
    });
    var fg = paths.filter(function (p) {
      return bg.indexOf(p) < 0;
    });
    [bg[0], fg[0]].forEach(function (first, i) {
      if (!first) return;
      var like =
        heads.filter(function (p) {
          return (i ? fg : bg).indexOf(p) >= 0;
        })[0] || first;
      Object.keys(cache.cx).forEach(function (v) {
        var h = document.createElementNS(NS, 'path');
        h.setAttribute('d', ellipsePath(cache.cx[v], -1.25, 2.35, 1.75));
        h.setAttribute('class', 'hair');
        ['style', 'fill'].forEach(function (a) {
          if (like.getAttribute(a)) h.setAttribute(a, like.getAttribute(a));
        });
        first.parentNode.insertBefore(h, first);
      });
    });
    // Make room above the heads for the bun.
    var vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb[1] > -3.2)
      svg.setAttribute('viewBox', [vb[0], -3.2, vb[2], vb[3] + vb[1] + 3.2].join(' '));
    svg.classList.add('female');
    return true;
  }

  global.LLFemale = { reshape: reshape };
})(window);
