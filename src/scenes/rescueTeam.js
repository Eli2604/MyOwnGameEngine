/**
 * Search and rescue at the farmhouse (PLAN3 FR): the scene an AI client built through the editor's MCP tools alone
 * (scripts/mcp-showcase.mjs; docs/showcase/rescue-team-script.md), as exportScene gave it: the terrain (its areas,
 * the brush layer, the forests), the furnished house, the rescue team and the casualty as groups (their agents'
 * definitions in them: bodies, looks, groom, clothes by patterns, kit, skills), the film cameras and the movie's
 * script. Made again by running the test drive and its save stage; then node scripts/scenes.mjs export rescueTeam.
 */
export const RESCUE_TEAM = {
 "weather": {
  "ambient": 12,
  "humidity": 0.6,
  "windSpeed": 2.5,
  "windDir": 60,
  "rain": 0,
  "hail": 0,
  "hailSize": 15,
  "fog": 0,
  "sunshine": 0.85,
  "clouds": -1,
  "cloudKind": "auto",
  "cloudBase": 0,
  "lightning": 0,
  "season": "autumn",
  "snowCover": 0,
  "iceCover": 0,
  "iceSpeed": 1,
  "snowSpeed": 1,
  "vary": "fixed",
  "waterClarity": 0.9,
  "turbidity": 0,
  "grease": 0,
  "waterTurbulence": 0,
  "day": null,
  "year": 2026,
  "time": 17.2,
  "latitude": 51.5,
  "longitude": 0,
  "utcOffset": 0,
  "clock": "fixed",
  "timeSpeed": 60,
  "seasonFollowsDate": false,
  "kp": 2
 },
 "name": "Search and rescue at the farmhouse",
 "description": "A farmhouse in a fold of the hills at the end of an autumn afternoon: a search-and-rescue team (a rescuer, her colleagues and their dog) built through the engine’s MCP tools from the base body up, searching the house and bringing a casualty out (PLAN3 FR; docs/showcase/rescue-team-script.md).",
 "world": {
  "size": [
   56,
   16,
   56
  ],
  "h": 0.25,
  "ground": "soil"
 },
 "objects": [
  {
   "type": "terrain",
   "params": {
    "width": 56,
    "depth": 56,
    "base": 1.5,
    "surface": "grass",
    "moisture": 0.42,
    "tall": 0.12,
    "level": -0.2,
    "snow": 0.3,
    "edge": 0,
    "sea": false,
    "tideRange": 0,
    "fetch": 0,
    "shell": 1.2,
    "seed": 7,
    "areas": [
     {
      "enabled": true,
      "shape": "ellipse",
      "rotation": 20,
      "mode": "add",
      "slope": 11,
      "profile": "smooth",
      "noise": 0.7,
      "surface": "grass",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "The hill",
      "x": -15,
      "z": -15,
      "width": 30,
      "depth": 24,
      "height": 4.5
     },
     {
      "enabled": true,
      "shape": "ellipse",
      "rotation": -8,
      "mode": "add",
      "slope": 7,
      "profile": "smooth",
      "noise": 0.5,
      "surface": "grass",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "The ridge",
      "x": 10,
      "z": -22,
      "width": 34,
      "depth": 10,
      "height": 2.6
     },
     {
      "enabled": true,
      "shape": "ellipse",
      "rotation": 35,
      "mode": "add",
      "slope": 1.2,
      "profile": "smooth",
      "noise": 0.5,
      "surface": "rock",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "Rocks on the hill",
      "x": -18,
      "z": -17,
      "width": 7,
      "depth": 5,
      "height": 0.8
     },
     {
      "enabled": true,
      "shape": "ellipse",
      "rotation": 0,
      "mode": "add",
      "slope": 0,
      "profile": "smooth",
      "noise": 0,
      "surface": "mud",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "The pond’s shore",
      "x": 15,
      "z": 13,
      "width": 14,
      "depth": 11,
      "height": 0
     },
     {
      "enabled": true,
      "shape": "ellipse",
      "rotation": 0,
      "mode": "add",
      "slope": 2.2,
      "profile": "smooth",
      "noise": 0,
      "surface": "water",
      "moisture": null,
      "tall": null,
      "level": -0.35,
      "snow": 0.3,
      "name": "The pond",
      "x": 15,
      "z": 13,
      "width": 11,
      "depth": 8,
      "height": -1.3
     },
     {
      "enabled": true,
      "shape": "rectangle",
      "rotation": 0,
      "mode": "level",
      "slope": 3,
      "profile": "smooth",
      "noise": 0,
      "surface": "gravel",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "The yard",
      "x": -2,
      "z": 2,
      "width": 17,
      "depth": 14,
      "height": 0
     },
     {
      "enabled": true,
      "shape": "rectangle",
      "rotation": 0,
      "mode": "add",
      "slope": 1,
      "profile": "smooth",
      "noise": 0,
      "surface": "soil",
      "moisture": null,
      "tall": null,
      "level": -0.2,
      "snow": 0.3,
      "name": "The track",
      "x": -2,
      "z": 18,
      "width": 3.2,
      "depth": 20,
      "height": 0
     }
    ],
    "layer": {
     "cell": 0.5,
     "nx": 112,
     "nz": 112,
     "x0": -28,
     "z0": -28,
     "h": "0*586,1*5,0*104,-2,-3*2,2,5,3*2,4,2,1,0*99,2*2,0,-4,-6,-5,1,7,11,8,4,3*2,2,0*96,1,3,5,4,-1,-7,-9,-7,2,10,16,11,5*3,4,1,0*94,1,2,3,5,2,-3,-11,-14,-8,7,18,8,7*2,10*2,6,-1,-3,0*92,-1,0,-1,-2*2,-4,-8,-19,-21,-9,3,12*2,8,4,13*2,5,-3,-5,-2,0*88,1,2,1,0,-3,-8,-12*2,-13,-14,-27,-28,-10,-1,6,14,10,2,16*2,4,-5,-8,-5,-1,1,0*84,1,2,4,5,6,5,-6,-13,-20*2,-23,-29,-34,-32,-18,0,13,19,16,10,17*2,8,-3,-9,-10,-5,-2,0*84,2,4,6,7,8,7,-4,-10,-17,-22,-23,-24,-26,-25,-16,-1,10,7,6,5,6*2,1,-6,-11,-13,-9,-4,0*83,1,3,7,9,8,9,8,1,-3,-7,-22,-20,-15*2,-14,-13,-1,5,-10,-9,-4,-9,-10,-11,-12*2,-15,-11,-6,0,1,0*81,2,7,8,10*2,5,2,-7*2,-9,-17,-15,-11,-5,-3*2,0,2,-2,-10,-21,-27,-25,-14,-6,-1,-4,-3,-2,-4*2,-2,-1,0*79,2,8,9,10,11,4,1,-8,-10,-11,-14,-12,-9,-2,0,-2,-1,0,2,-8,-24,-29,-27,-14,-4,2,-3,-2,-1,-7*2,-4,-1,0*81,4,6,8,10,9,-1,-11,-18,-7,-4,-2,3,2,-3,-4*2,9,-2,-20,-23,-21,-12,-4,1,-11,-7,-1,-7,-6,-1,2*2,0*78,-1,-2,-4,2,12,20,19,9,-5,-15,-5,1,7,9*2,12,13,14,20,4,-19,-28,-26,-14,-7,-2,-10,-2,10,1,-1,3,7,6,3,0*76,-1,-2,-4,-9,-1,15,27*2,16,-2,-13,-3,5,13*2,14,23,25,26*2,8,-16,-31,-30,-15,-8,-3,-10,1,18,8,5,9,13,12,7,2,0*75,-1,-2,-3,-1,5,14,27,25,5,-7,-14,-1,6,13,12,14,26,22,19,12,7,0,-29,-30,-9,0,5,-11,-4,8,10,11,17,18,15,9,3,0*77,1,7,12,18,24,22,10,-2,-9,-2,3,10,9*2,13,18,21,13,6,-2,-23,-24,-9,0,5,-7,-4,2*2,3,9,11,10,4,1,0*76,2,6,14,20,24,21,20,19,8,-1,-5,-1,6*2,3,-5,13,25,17,6,-9,-16*2,-10,-1,5,-1,-3,-6,-9,-8,-4,-2,-1,-5,-2,0*76,1,7,17,21,23,25,23,6,-1,-6,-8,-9,-11,-13*2,-8,2,9,8,3,-5,-3,1,12,13,14,15,8,-2*2,-3,-9,-11*3,-5,-1,0*75,1,6,14,19,21,24,23,7,0,-6,-10,-12,-16,-14,-12,-3,2,7,10,6,-1*2,3,13,14,15,16,10,2,1,-1,-10,-13*2,-11,-5,-1,0*76,4,11,17,22,19,20,21,9,-1,-11,-12,-11,0,3,9*2,13,22,19,11,0,-3,0,6,9,3*2,5,1,-3,-13,-15,-13,-4,-2,0*77,2,6,10,13,17,19,16,9,1,-12,-8,-2,4,5,6,5,7,15,16,15,7,4,2,7,8,-3,-7,-11*3,-9,-4,-1,1*2,0*77,1,3,5,7,12,15,12,6,1,-11,-5,4,5,4*2,3,4,10,13,16,13,11,4,7*2,-7,-14,-21,-20,-16,-7,2,6,3,2,0*78,1,2,5,7,8,9,0,-8*2,-2,5,4,3,2*2,3,7,11,15,23,21,1,5,7,-3,-6,-8,-21,-19,-6,0,2,1*2,0*80,1,2,3,5,0,-5*2,-1,3*2,2,1*3,2,6,13,21*2,6*2,5,-1,-2,-3,-14*2,-7,-3,-1*2,0*83,1*2,0,-2,-3,-1,1*2,0*4,-1,2,10,16,18,12,6,2,0,1*2,-6,-7,-8,-5,-3,-1,0*97,2,9,13,12,9,6,9,7,4,-6,-7*2,-6,-3,-1,0*97,1,5,7*2,5,4,6,4,2,-3,-4*2,-2,-1,0*98,1*2,2,0,-1,-2,-1*3,1,0,-1,0*104,-1,-2*2,-1,0,1,0*330,1*2,0*111,1,2,1*2,0*105,-1*3,0,2*2,1,0*104,1*3,0,1*3,0*2,1,0*102,2*4,1,0*3,1*4,0*100,1*7,2*4,1*2,0*98,1,0*3,1*2,2*2,3*4,2,1,0*97,1*5,2*2,3*5,2,1*2,0*98,1*2,2,3*7,2,1*2,0*99,1,2*2,3*5,2,1*2,0*101,1*2,2,3*3,2,1*2,0*104,1*2,2*2,1*2,0*7131",
     "s": "0*8227,1*2,0*109,1*4,0*107,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*106,1*6,0*107,1*4,0*109,1*2,0*2859",
     "v": "0*84,2*8,0*102,2*12,0*98,2*16,0*95,2*18,0*30,1*6,0*57,2*20,0*26,1*12,0*54,2*20,0*24,1*16,0*51,2*22,0*22,1*18,0*50,2*22,0*21,1*20,0*48,2*24,0*19,1*22,0*47,2*24,0*18,1*24,0*46,2*24,0*18,1*24,0*46,2*24,0*17,1*26,0*45,2*24,0*17,1*26,0*45,2*24,0*17,1*26,0*45,2*24,0*16,1*28,0*44,2*24,0*16,1*28,0*45,2*22,0*17,1*28,0*45,2*22,0*17,1*28,0*46,2*20,0*18,1*28,0*46,2*20,0*18,1*28,0*47,2*18,0*20,1*26,0*49,2*16,0*21,1*26,0*51,2*12,0*23,1*26,0*53,2*8,0*26,1*24,0*88,1*24,0*89,1*22,0*91,1*20,0*93,1*18,0*95,1*16,0*98,1*12,0*103,1*6,0*5905,2*4,0*106,2*8,0*102,2*12,0*10,2*8,0*81,2*14,0*7,2*12,0*79,2*14,0*6,2*14,0*77,2*16,0*4,2*16,0*76,2*16,0*3,2*18,0*74,2*17,0*3,2*18,0*74,2*17,0*2,2*20,0*73,2*17,0*2,2*20,0*73,2*17,0*2,2*20,0*74,2*16,0*2,2*20,0*74,2*16,0*2,2*20,0*75,2*14,0*3,2*20,0*75,2*14,0*3,2*20,0*76,2*12,0*4,2*20,0*78,2*8,0*7,2*18,0*81,2*4,0*9,2*18,0*95,2*16,0*97,2*14,0*99,2*12,0*102,2*8,0*768",
     "surfaces": [
      "mud"
     ],
     "vegs": [
      {
       "trees": "mix: needle",
       "treeDensity": 7,
       "treeAge": 60,
       "ageSpread": 0.5,
       "shrubs": 6,
       "shrubKind": "mix: needle",
       "flowers": 0,
       "flowerColor": "mixed",
       "mushrooms": 0.1,
       "mushroomKind": "mixed",
       "grassTufts": 0.5,
       "deadWood": 1.5,
       "webs": 0,
       "ecology": 1,
       "stones": 0,
       "stoneSize": 0.5,
       "vegSeed": 1
      },
      {
       "trees": "mix: broadleaf",
       "treeDensity": 4,
       "treeAge": 70,
       "ageSpread": 0.6,
       "shrubs": 8,
       "shrubKind": "mix: broadleaf",
       "flowers": 0.5,
       "flowerColor": "wildflowers",
       "mushrooms": 0.15,
       "mushroomKind": "mixed",
       "grassTufts": 1,
       "deadWood": 2,
       "webs": 0,
       "ecology": 1,
       "stones": 0,
       "stoneSize": 0.5,
       "vegSeed": 2
      }
     ],
     "water": -0.2
    },
    "heightmap": null
   },
   "x": 28,
   "z": 28,
   "rotation": 0,
   "ignite": false
  },
  {
   "type": "furnishedHouse",
   "params": {
    "furnished": true,
    "books": true,
    "lamps": true,
    "seed": 1
   },
   "x": 26,
   "z": 29,
   "rotation": 0,
   "ignite": false
  },
  {
   "type": "agentGroup",
   "params": {
    "name": "Rescue team",
    "groupId": "gmxi3g5ja1",
    "kind": "squad",
    "side": "friend",
    "unit": "Alpha",
    "threatX": 0,
    "threatZ": -20,
    "seed": 1,
    "def": {
     "id": "gmxi3g5ja1",
     "name": "Rescue team",
     "kind": "squad",
     "notes": "Search and rescue: Lena leads, Kaya searches, Tom and Ravi carry, Ines on the radio.",
     "side": "friend",
     "unit": "Alpha",
     "members": [
      {
       "agent": "Lena",
       "count": 1,
       "agentDef": {
        "name": "Lena",
        "kind": "human",
        "notes": "Search-and-rescue team leader, a paramedic and dog handler.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "recruit",
        "rank": "",
        "kit": {
         "primary": "none",
         "mags": 0,
         "sidearm": "none",
         "sideMags": 0,
         "frag": 0,
         "smoke": 0,
         "flash": 0,
         "gas": 0,
         "mask": false,
         "pack": "assault",
         "armour": "none",
         "helmet": true,
         "nvg": false,
         "headcam": false,
         "radio": "handheld",
         "rope": true,
         "medkit": "bag",
         "drone": false,
         "breach": false,
         "cutters": false,
         "knife": false,
         "torch": true,
         "ghillie": false,
         "water": 1.5,
         "fins": false,
         "breather": "none",
         "drybag": false,
         "weights": 0,
         "diveWorn": false
        },
        "skills": [
         "swim",
         "jump",
         "bicycle",
         "car"
        ],
        "looks": {
         "outfit": "#6a4f3a",
         "outfitAmount": 1,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "light",
         "hair": "ponytail",
         "hairColour": "#5a3a22",
         "beard": "clean",
         "age": 0.32,
         "tattoos": false,
         "chains": false,
         "ropes": false,
         "groom": {
          "v": 1,
          "regions": {
           "scalp": {
            "len": 0.34,
            "dens": 0.92,
            "clump": 0.38,
            "curl": 0.22,
            "lie": 0.7,
            "root": "#3b2414",
            "tip": "#7c5534"
           },
           "brows": {
            "len": 0.008,
            "dens": 0.8,
            "root": "#3b2414"
           }
          }
         },
         "cloth": {
          "v": 1,
          "g": [
           {
            "t": "tshirt",
            "col": "#3c4148",
            "layer": 0,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ]
            ]
           },
           {
            "t": "cargo",
            "col": "#2d3034",
            "s": [
             [
              0,
              1,
              1,
              4
             ],
             [
              0,
              3,
              1,
              2
             ],
             [
              2,
              3,
              3,
              0
             ],
             [
              2,
              1,
              3,
              2
             ],
             [
              0,
              4,
              2,
              0
             ],
             [
              1,
              1,
              3,
              3
             ]
            ]
           },
           {
            "t": "jacket",
            "mat": "nylon",
            "col": "#c0321e",
            "col2": "#e8e2cf",
            "thick": 0.5,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ],
             [
              4,
              2,
              0,
              0
             ],
             [
              5,
              2,
              1,
              7
             ],
             [
              4,
              1,
              5,
              3
             ],
             [
              4,
              3,
              5,
              1
             ]
            ]
           },
           {
            "t": "boots",
            "col": "#2b2420"
           },
           {
            "t": "gloves",
            "col": "#3a332c"
           }
          ]
         },
         "face": {
          "eyeSize": -0.15,
          "upperLip": 0.1,
          "lowerLip": 0.12,
          "browArch": 0.15,
          "noseWidth": -0.1,
          "noseBridge": 0.15,
          "cheekbones": 0.2,
          "jaw": -0.15,
          "chin": 0.1,
          "lines": 0.15,
          "fem": 1,
          "iris": "#4f7a4a",
          "lips": "#b07068"
         }
        },
        "body": {
         "preset": "woman",
         "head": 0.95,
         "neck": 1.04,
         "neckW": 0.8,
         "chest": 1,
         "waist": 1.06,
         "torsoW": 0.88,
         "shoulders": 0.94,
         "hips": 1.08,
         "upperArm": 1,
         "upperArmW": 0.82,
         "foreArm": 0.99,
         "foreArmW": 0.8,
         "hand": 0.93,
         "thigh": 1.03,
         "thighW": 0.95,
         "shin": 1.04,
         "shinW": 0.88,
         "foot": 0.93,
         "layers": {
          "muscle": {
           "neck": {
            "v": -0.087,
            "d": 0.55
           },
           "deltoids": {
            "v": 0.35,
            "d": 0.6
           },
           "chest": {
            "v": 0.263,
            "d": 0.55
           },
           "biceps": {
            "v": 0.25,
            "d": 0.6
           },
           "triceps": {
            "v": 0.25,
            "d": 0.6
           },
           "forearms": {
            "v": 0.3,
            "d": 0.65
           },
           "lats": {
            "v": 0.4,
            "d": 0.55
           },
           "abs": {
            "v": 0.2,
            "d": 0.5
           },
           "glutes": {
            "v": 0.35,
            "d": 0.5
           },
           "quads": {
            "v": 0.45,
            "d": 0.6
           },
           "hamstrings": {
            "v": 0.45,
            "d": 0.6
           },
           "calves": {
            "v": 0.4,
            "d": 0.7
           }
          },
          "fat": {
           "total": 0.21,
           "belly": 0.6,
           "hips": 1.25,
           "buttocks": 1.25,
           "thighs": 1.15,
           "chest": 2.1,
           "arms": 0.85,
           "face": 0.9
          },
          "skin": {
           "veins": 0.3,
           "tendons": 0.35,
           "age": null,
           "scars": [
            [
             0.33,
             1.05,
             0.04,
             0.36,
             0.98,
             0.05,
             0.004
            ]
           ]
          }
         },
         "sculpt": {
          "layers": [
           {
            "name": "Layer 1",
            "k": 1,
            "d": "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"
           }
          ]
         },
         "posture": {
          "stoop": 0.05,
          "sway": 0.1
         },
         "asym": {
          "armW": -0.03
         }
        },
        "dog": null,
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": "civilian",
        "voice": {
         "sex": 0.1,
         "pitch": 1,
         "frame": 0.92,
         "rate": 1.05
        }
       }
      },
      {
       "agent": "Tom",
       "count": 1,
       "agentDef": {
        "name": "Tom",
        "kind": "human",
        "notes": "Search-and-rescue team: a rescuer.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "recruit",
        "rank": "",
        "kit": {
         "primary": "none",
         "mags": 5,
         "sidearm": "none",
         "sideMags": 2,
         "frag": 0,
         "smoke": 0,
         "flash": 0,
         "gas": 0,
         "mask": false,
         "pack": "none",
         "armour": "none",
         "helmet": false,
         "nvg": false,
         "headcam": false,
         "radio": "none",
         "rope": false,
         "medkit": "none",
         "drone": false,
         "breach": false,
         "cutters": false,
         "knife": false,
         "torch": false,
         "ghillie": false,
         "water": 1,
         "fins": false,
         "breather": "none",
         "drybag": false,
         "weights": 0,
         "diveWorn": false
        },
        "skills": [
         "swim",
         "jump",
         "bicycle",
         "car"
        ],
        "looks": {
         "outfit": "#6a4f3a",
         "outfitAmount": 1,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "medium",
         "hair": "short",
         "hairColour": "#2b1d13",
         "beard": "stubble",
         "age": 0.45,
         "tattoos": false,
         "chains": false,
         "ropes": false,
         "groom": {
          "v": 1,
          "regions": {
           "scalp": {
            "len": 0.03,
            "dens": 0.85,
            "clump": 0.38,
            "curl": 0.22,
            "lie": 0.7,
            "root": "#3b2414",
            "tip": "#7c5534"
           },
           "brows": {
            "len": 0.008,
            "dens": 0.8,
            "root": "#3b2414"
           },
           "beard": {
            "len": 0.004,
            "dens": 0.7
           }
          }
         },
         "cloth": {
          "v": 1,
          "g": [
           {
            "t": "tshirt",
            "col": "#3c4148",
            "layer": 0,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ]
            ]
           },
           {
            "t": "cargo",
            "col": "#2d3034",
            "s": [
             [
              0,
              1,
              1,
              4
             ],
             [
              0,
              3,
              1,
              2
             ],
             [
              2,
              3,
              3,
              0
             ],
             [
              2,
              1,
              3,
              2
             ],
             [
              0,
              4,
              2,
              0
             ],
             [
              1,
              1,
              3,
              3
             ]
            ]
           },
           {
            "t": "jacket",
            "mat": "nylon",
            "col": "#c0321e",
            "col2": "#e8e2cf",
            "thick": 0.5,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ],
             [
              4,
              2,
              0,
              0
             ],
             [
              5,
              2,
              1,
              7
             ],
             [
              4,
              1,
              5,
              3
             ],
             [
              4,
              3,
              5,
              1
             ]
            ]
           },
           {
            "t": "boots",
            "col": "#2b2420"
           },
           {
            "t": "gloves",
            "col": "#3a332c"
           }
          ]
         },
         "face": {
          "eyeSize": 0.08,
          "upperLip": 0.15,
          "lowerLip": 0.2,
          "browArch": 0.25,
          "browThick": 0.3,
          "noseWidth": 0.15,
          "noseBridge": 0.15,
          "cheekbones": 0.35,
          "jaw": 0.35,
          "chin": 0.2,
          "lines": 0.15,
          "fem": 0,
          "iris": "#5a3a1e",
          "lips": "#b86a62"
         }
        },
        "body": {
         "preset": "average",
         "head": 0.961,
         "neck": 0.963,
         "neckW": 0.991,
         "chest": 0.964,
         "waist": 0.978,
         "torsoW": 0.972,
         "shoulders": 0.969,
         "hips": 1.003,
         "upperArm": 0.946,
         "upperArmW": 0.993,
         "foreArm": 0.958,
         "foreArmW": 0.956,
         "hand": 0.997,
         "thigh": 0.951,
         "thighW": 0.997,
         "shin": 0.936,
         "shinW": 0.959,
         "foot": 0.973,
         "layers": {
          "muscle": {
           "neck": {
            "v": 0.533,
            "d": 0.5
           },
           "deltoids": {
            "v": 0.299,
            "d": 0.5
           },
           "chest": {
            "v": 0.178,
            "d": 0.5
           },
           "biceps": {
            "v": 0.408,
            "d": 0.5
           },
           "triceps": {
            "v": 0.451,
            "d": 0.5
           },
           "forearms": {
            "v": 0.29,
            "d": 0.5
           },
           "lats": {
            "v": 0.345,
            "d": 0.5
           },
           "abs": {
            "v": 0.382,
            "d": 0.5
           },
           "glutes": {
            "v": 0.335,
            "d": 0.5
           },
           "quads": {
            "v": 0.278,
            "d": 0.5
           },
           "hamstrings": {
            "v": 0.429,
            "d": 0.5
           },
           "calves": {
            "v": 0.409,
            "d": 0.5
           }
          },
          "fat": {
           "total": 0.263,
           "belly": 0.735,
           "hips": 0.824,
           "buttocks": 0.872,
           "thighs": 0.805,
           "chest": 0.856,
           "arms": 1.159,
           "face": 0.953
          },
          "skin": {
           "veins": null,
           "tendons": null,
           "age": null,
           "scars": []
          }
         },
         "sculpt": {
          "layers": [
           {
            "name": "Layer 1",
            "k": 1,
            "d": "AgNvEoM5wQ3uA9T1gAcCywIDygIDywICywIDz4EHBMkCBcgCBscCBsgCBcgCBckCBckCBMoCBMoCA8wCAswCAfyzAwEiAqYCBh8GowIHHAiiAggcCaACCRwJoQIIHAmhAggcCKICBx4HogIIHQihAgceCKECBx4IoQIHHgigAgkdCKACCB4IoAIIHgigAggeCKECBx4IoQIHHgejAgUgBaYCAiIDw4kDBccCB8YCCMYCCMUCCU8B9QEJxQIGyAIGyAIFyQIFyQIFyQIFygIDywIDywICrrEDAcoCBSAFpAIGHgeiAggdB6ICCB0IoQIIHQihAgceB6ICBx4HogIHHgeiAgceCKECBx4HogIHHgehAggeCKACCB4IoAIIHgigAggfB6ACCB4IoAIIHgigAggeCKACByAHoQIGIQWjAgQiBIr/AgLKAgbHAgfGAglMA/YBCUwE9AEKTQTzAQZSBPIBBVQE8QEFVgLxAQTKAgTKAgTKAgTKAgXKAgTKAgTKAgTLAgLHtgMBKAGkAgH3AgL1EQHNAgHNAgHMAgMEASQBoQIDJAEDA6ECAgMCHwEDA6ECBx8HoQIGIAehAgYhBaQCAyMDif8CA8kCBscCCE0E9AEJTQbxAQdQB/ABBVMG8AEFUwfvAQRUB+8BBFcE7wEEWQLvAQRZAu8BBMoCBMoCBMsCBMoCBMsCBMoCA8nlBgT2AQRPBvQBAlIH8gECUwjwAQNTCPABAlcG7gEDWAXtAQRZBO0BA1oE7QEDWwTsAQRaBOwBBFsD7QEDWwLuAQNcAe4BBMsCBMoCBMoCBMsCAbDgBgTJAgbIAgfGAgnIAgbJAgXKAgTvAQFbBO0BAlsE7AECXQPsAQJdA+wBA1wD7AEDXAPsAQNcA+wBBFsD7QEDXALtAQRcAe4BA8sCA/7iBgTJAgbHAgjKAgXJAgXKAgTLAgPLAgTKAgTLAgPsAQFeA+sBAl4D6wECXgPrAQNdA+sBA1wE6wEDXAPtAQNcAu0BBFwBvucGA8wCBMsCBMsCBMoCBMsCA8sCA8sCA8sCA8sCA+wBAV4D7AEBXgPsAQFeA+sBA10D7QEBXQPuAQFcAqvvBgLNAgPLAgTLAgPLAgPLAgPLAgPLAgPLAgPLAgPLAgPLAgLLAgPLAgPI9AYCzAIDzAICzAICzAICzAICzAICzAICywIDywIDywICzAICl/cGAc0CAswCAswCAswCAswCAswCAssCA8sCA8sCA4D/BgLMAgLMAgLMAgPLAgLMAgLLAgPNAgGchAcBwdsiAc0CAc0CAc0CAc0CAc0CAbuJBwHKAgECAcoCAQIBygIBgf8GAc0CAdIPAQIB/v4GAc0CAQIBswoBzQIBAgHKAgECAcoCAQIBmwUBzQIBl/cGAcoCAQIBygIBAgGXBQHNAgGeBQHJAgGX9wYBzQIBAwHNAgHNAgGyAgEZArMCARUBtwIBFALMAgICAckCAQMByQIBAwHJAgHMAgLk+QYBuwIBEQG7AgERAgIBtwIBEAMCAbcCARACAwHIAgEEAbMCARQDAgHIAgICAscCAQIBAQHIAgHSAgHNAgHI9AYByQIBBAG1AgESBAEBtQIBEwW1AgERAQICtwIBEQICArYCAgYCBAMCAgECtwIBDQEBAQICAQG3AgEQAQICzQIBzQIBg/cGARIByQIBywIBAwLIAgICA8YCAQEBAgLEAgMBAQIDwQIBBQICAr0CAQQBBgEBAQEBmgUByfQGAc0CAcwCAssCA8oCAQEBywIDygIBAQLIAgIBAcYCAQMBAQHHAgECAgCwEzsz7ZnzbPs8/ttv7bb+9t/e2+270AAIwDFBtBhJNtLPFSbaTeKq22k3tVW3i3ik80tspWzLbSRtLYSNpZiRmizEjNLMSM0GJGaDCMAYjAGWAYExzMfMzP5tmf9j2Y/+22zP/ttt//b3m//73vb//ve9v/73vP/73vb+9vtuwAEwMiGBiU20PJKbaW8Uu28W9qU3pbxKe0ttFPC20kbS2CNpZgmaDETNLMRM0GJGAxIwDEjAGSYAZAAAAAAAgzsGByzMM+DZjH8GY/4xj/4zP/+zf//bb//7b3//23v/+29v/t7f97b+9nYAIJkhksAZAAAAAAAjBiBhmyTDNtSM23SGePqGNv+hs/+rbf/1Zv/+m//6b//jf/Nv+bfZuwYBmDMwZtshs809nmp+bap7e3V573d3t7fd1t7f31b3v/6tv/pv+m/jfM7EAwZgzM3mzftj/bL/22n/tvT/3vV/73uvv97fX373vuvb33Lbfy2+G5oAYGaeyfsn/h/+P/9j//eP//2X//7av//bV//tud/7eq3t6m2pkMMPJ+T/F/+X//p//+P//8f//7V//+y///F/+yX+y9tZnp+l/q//V//6v//0///0///y///T//H/nszZ+r9f5/+v/9f/+v/9f/p/jzNnr9f6/z/P9PZjPXr08zGwAAAAAZgQABi1rNY1kWgAFrWss7VtZYDc7K1spNWa2sya2F4WDGtbWLLMFpgD5t8zfM24bczQ0wAaawAAQYhiRskzCRskbEmZI2IMIMhgjJgCNGARkYCYWAAAAAAAAAAABkMIYTBDBgYZj+zb6Zt/Btvozb5M2Pg2b4zcYhgZGJllgACMjBLNJsKNpGxJmUbEGQYjBGTAJkwCMjATFgAAAAAAAAADQZAxDCGEMIYQwgxGIAAAnBuJtSGyqo2ynJG2k5Qjoi3QOEAw8TyeT0tAAADDRhDEMhiAAAhLFBqhUbVIUiqElIkkRKIKRKCIDDY8PF6WVKCoVUCqAqkF8gnwE4JEhCwAMGx4eLyYkUhUY6WH8M/5m/g+Q+BwQADMZjG2NmmMoSxIx9mf2Z/Zv5v5nw4QAwbDGGMwAmjQ7HG+b4+PshowwbDGYsjdnNzc0DGMwYskljMYwABrGAAABVVtttttV1VW1Ve2222Xrbv3ftt7bCXotJ3Veta/VW2hrTdoWXgAIrcaphr16l6NeNWFttq9PXlqYwNlJYIh7JP3JM/uSZP0mZP2Tk/uTM/uZw/czPuZPvJZVESCkCiEiKEiqzIqskiVQzFqGSNqTMW0mYNtJzFukzjbTOW1mZWpOS2szJa2TltZmS2szG6mcltTmN1MzFtZmRtpmYtoZjakzG1ZnG2mZK2k5i7ScnWk5F2kydUmSrQnqSbUPT0ekk+kJk/Qkkz9AmTP0SZMj+pJMk/oZJ/pOSf9mZn+ycz/ZnM/szk9ydyWKDFIKhipIKrMjUMi1JMtQzBbScltJmDbTOO6TmNtM47WZxtScdrMxtTMbrMyO1mcbqcx2szjdTOLazONtM5FtZnG1JmLazmLtMzGuk5l2mZjauZi7TJxtSZi2kzGqzMWrMxVJGoZFSSpIgICVITQYZopJIr0oSTFXpUJkxV60RU+oiJ+oCfqz+of6E/rJ/STPsk6TNhLFUVRaq9yW2PZlqZI1ZMakjUkijIrIggkQYJQhFVKITFqqNQVqKtalSqqpQ1qgqdapTtqvtVPavtX6J6B0JsJYKiEVURWiItURBaqC+ogr6IqnVVulatq1tWtrWvartXUdCUIhAUUEVQFVCPqEPqSfoR/QE+oD9RPVW9Wl1VtVVUoooKDBAUCKIQ6SHpIfZD7D9hP0J+kf0g/QH0EegioiIoCACFIbIbA7CdJ7D7D9k/ZD6Q+yGoDQEQUQsCk2HZOw9k9k7DSUQBYgiWUpSwQQAAYxEQAAAAAAAAAAAAAAAAAAAEQAAAAAFAAAAEAABgIAAAABAGQBAYCIAwQQAgAAAIAAAogqIAAAAAAggA="
           }
          ]
         },
         "posture": {
          "stoop": 0.047,
          "sway": 0.195,
          "head": 0.11,
          "lean": 0.078
         },
         "asym": {
          "arm": 0.005,
          "armW": -0.025
         }
        },
        "dog": null,
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": "civilian",
        "voice": null
       }
      },
      {
       "agent": "Ines",
       "count": 1,
       "agentDef": {
        "name": "Ines",
        "kind": "human",
        "notes": "Search-and-rescue team: a rescuer.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "recruit",
        "rank": "",
        "kit": {
         "primary": "none",
         "mags": 5,
         "sidearm": "none",
         "sideMags": 2,
         "frag": 0,
         "smoke": 0,
         "flash": 0,
         "gas": 0,
         "mask": false,
         "pack": "none",
         "armour": "none",
         "helmet": false,
         "nvg": false,
         "headcam": false,
         "radio": "none",
         "rope": false,
         "medkit": "none",
         "drone": false,
         "breach": false,
         "cutters": false,
         "knife": false,
         "torch": false,
         "ghillie": false,
         "water": 1,
         "fins": false,
         "breather": "none",
         "drybag": false,
         "weights": 0,
         "diveWorn": false
        },
        "skills": [
         "swim",
         "jump",
         "bicycle",
         "car"
        ],
        "looks": {
         "outfit": "#6a4f3a",
         "outfitAmount": 1,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "tan",
         "hair": "long",
         "hairColour": "#1c1410",
         "beard": "clean",
         "age": 0.25,
         "tattoos": false,
         "chains": false,
         "ropes": false,
         "groom": {
          "v": 1,
          "regions": {
           "scalp": {
            "len": 0.45,
            "dens": 0.95,
            "clump": 0.45,
            "curl": 0.55,
            "lie": 0.7,
            "root": "#3b2414",
            "tip": "#7c5534"
           },
           "brows": {
            "len": 0.008,
            "dens": 0.8,
            "root": "#3b2414"
           }
          }
         },
         "cloth": {
          "v": 1,
          "g": [
           {
            "t": "tshirt",
            "col": "#3c4148",
            "layer": 0,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ]
            ]
           },
           {
            "t": "cargo",
            "col": "#2d3034",
            "s": [
             [
              0,
              1,
              1,
              4
             ],
             [
              0,
              3,
              1,
              2
             ],
             [
              2,
              3,
              3,
              0
             ],
             [
              2,
              1,
              3,
              2
             ],
             [
              0,
              4,
              2,
              0
             ],
             [
              1,
              1,
              3,
              3
             ]
            ]
           },
           {
            "t": "jacket",
            "mat": "nylon",
            "col": "#c0321e",
            "col2": "#e8e2cf",
            "thick": 0.5,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ],
             [
              4,
              2,
              0,
              0
             ],
             [
              5,
              2,
              1,
              7
             ],
             [
              4,
              1,
              5,
              3
             ],
             [
              4,
              3,
              5,
              1
             ]
            ]
           },
           {
            "t": "boots",
            "col": "#2b2420"
           },
           {
            "t": "gloves",
            "col": "#3a332c"
           }
          ]
         },
         "face": {
          "eyeSize": 0.12,
          "upperLip": 0.25,
          "lowerLip": 0.3,
          "browArch": 0.25,
          "noseWidth": -0.2,
          "noseBridge": 0.15,
          "cheekbones": 0.25,
          "jaw": -0.25,
          "chin": 0.1,
          "lines": 0.15,
          "fem": 1,
          "iris": "#2e1d10",
          "lips": "#b86a62"
         }
        },
        "body": {
         "preset": "woman",
         "head": 0.984,
         "neck": 1.074,
         "neckW": 0.814,
         "chest": 1.03,
         "waist": 1.053,
         "torsoW": 0.905,
         "shoulders": 0.873,
         "hips": 1.088,
         "upperArm": 0.979,
         "upperArmW": 0.837,
         "foreArm": 0.963,
         "foreArmW": 0.788,
         "hand": 0.934,
         "thigh": 0.999,
         "thighW": 0.969,
         "shin": 0.986,
         "shinW": 0.865,
         "foot": 0.941,
         "layers": {
          "muscle": {
           "neck": {
            "v": 0.022,
            "d": 0.5
           },
           "deltoids": {
            "v": -0.072,
            "d": 0.5
           },
           "chest": {
            "v": -0.061,
            "d": 0.5
           },
           "biceps": {
            "v": 0.121,
            "d": 0.5
           },
           "triceps": {
            "v": 0.052,
            "d": 0.5
           },
           "forearms": {
            "v": 0.147,
            "d": 0.5
           },
           "lats": {
            "v": -0.066,
            "d": 0.5
           },
           "abs": {
            "v": 0.152,
            "d": 0.5
           },
           "glutes": {
            "v": 0.297,
            "d": 0.5
           },
           "quads": {
            "v": 0.009,
            "d": 0.5
           },
           "hamstrings": {
            "v": 0.267,
            "d": 0.5
           },
           "calves": {
            "v": 0.25,
            "d": 0.5
           }
          },
          "fat": {
           "total": 0.331,
           "belly": 0.848,
           "hips": 1.709,
           "buttocks": 1.94,
           "thighs": 1.623,
           "chest": 1.824,
           "arms": 1.027,
           "face": 1.149
          },
          "skin": {
           "veins": 0.1,
           "tendons": 0.2,
           "age": null,
           "scars": []
          }
         },
         "sculpt": {
          "layers": [
           {
            "name": "Layer 1",
            "k": 1,
            "d": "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"
           }
          ]
         },
         "posture": {
          "stoop": 0.044,
          "sway": 0.402,
          "head": 0.026,
          "lean": 0.071
         },
         "asym": {
          "arm": -0.003,
          "armW": -0.01
         }
        },
        "dog": null,
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": "civilian",
        "voice": null
       }
      },
      {
       "agent": "Ravi",
       "count": 1,
       "agentDef": {
        "name": "Ravi",
        "kind": "human",
        "notes": "Search-and-rescue team: a rescuer.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "recruit",
        "rank": "",
        "kit": {
         "primary": "none",
         "mags": 5,
         "sidearm": "none",
         "sideMags": 2,
         "frag": 0,
         "smoke": 0,
         "flash": 0,
         "gas": 0,
         "mask": false,
         "pack": "none",
         "armour": "none",
         "helmet": false,
         "nvg": false,
         "headcam": false,
         "radio": "none",
         "rope": false,
         "medkit": "none",
         "drone": false,
         "breach": false,
         "cutters": false,
         "knife": false,
         "torch": false,
         "ghillie": false,
         "water": 1,
         "fins": false,
         "breather": "none",
         "drybag": false,
         "weights": 0,
         "diveWorn": false
        },
        "skills": [
         "swim",
         "jump",
         "bicycle",
         "car"
        ],
        "looks": {
         "outfit": "#6a4f3a",
         "outfitAmount": 1,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "dark",
         "hair": "short",
         "hairColour": "#120d0a",
         "beard": "full",
         "age": 0.38,
         "tattoos": false,
         "chains": false,
         "ropes": false,
         "groom": {
          "v": 1,
          "regions": {
           "scalp": {
            "len": 0.02,
            "dens": 0.9,
            "clump": 0.38,
            "curl": 0.8,
            "lie": 0.7,
            "root": "#3b2414",
            "tip": "#7c5534"
           },
           "brows": {
            "len": 0.008,
            "dens": 0.8,
            "root": "#3b2414"
           },
           "beard": {
            "len": 0.02,
            "dens": 0.9,
            "curl": 0.6
           }
          }
         },
         "cloth": {
          "v": 1,
          "g": [
           {
            "t": "tshirt",
            "col": "#3c4148",
            "layer": 0,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ]
            ]
           },
           {
            "t": "cargo",
            "col": "#2d3034",
            "s": [
             [
              0,
              1,
              1,
              4
             ],
             [
              0,
              3,
              1,
              2
             ],
             [
              2,
              3,
              3,
              0
             ],
             [
              2,
              1,
              3,
              2
             ],
             [
              0,
              4,
              2,
              0
             ],
             [
              1,
              1,
              3,
              3
             ]
            ]
           },
           {
            "t": "jacket",
            "mat": "nylon",
            "col": "#c0321e",
            "col2": "#e8e2cf",
            "thick": 0.5,
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ],
             [
              4,
              2,
              0,
              0
             ],
             [
              5,
              2,
              1,
              7
             ],
             [
              4,
              1,
              5,
              3
             ],
             [
              4,
              3,
              5,
              1
             ]
            ]
           },
           {
            "t": "boots",
            "col": "#2b2420"
           },
           {
            "t": "gloves",
            "col": "#3a332c"
           }
          ]
         },
         "face": {
          "eyeSize": 0.08,
          "upperLip": 0.15,
          "lowerLip": 0.2,
          "browArch": 0.25,
          "noseWidth": 0.3,
          "noseBridge": 0.15,
          "cheekbones": 0.35,
          "jaw": 0.25,
          "chin": 0.1,
          "lines": 0.15,
          "fem": 0,
          "iris": "#2e1d10",
          "lips": "#b86a62"
         }
        },
        "body": {
         "preset": "average",
         "head": 1.035,
         "neck": 1.015,
         "neckW": 0.944,
         "chest": 1.046,
         "waist": 1.05,
         "torsoW": 0.94,
         "shoulders": 0.97,
         "hips": 0.928,
         "upperArm": 1.031,
         "upperArmW": 0.94,
         "foreArm": 1.034,
         "foreArmW": 0.917,
         "hand": 1.032,
         "thigh": 1.023,
         "thighW": 0.973,
         "shin": 1.044,
         "shinW": 0.907,
         "foot": 1.028,
         "layers": {
          "muscle": {
           "neck": {
            "v": 0.542,
            "d": 0.5
           },
           "deltoids": {
            "v": 0.496,
            "d": 0.5
           },
           "chest": {
            "v": 0.405,
            "d": 0.5
           },
           "biceps": {
            "v": 0.376,
            "d": 0.5
           },
           "triceps": {
            "v": 0.441,
            "d": 0.5
           },
           "forearms": {
            "v": 0.432,
            "d": 0.5
           },
           "lats": {
            "v": 0.471,
            "d": 0.5
           },
           "abs": {
            "v": 0.542,
            "d": 0.5
           },
           "glutes": {
            "v": 0.417,
            "d": 0.5
           },
           "quads": {
            "v": 0.673,
            "d": 0.5
           },
           "hamstrings": {
            "v": 0.425,
            "d": 0.5
           },
           "calves": {
            "v": 0.545,
            "d": 0.5
           }
          },
          "fat": {
           "total": 0.249,
           "belly": 1.057,
           "hips": 0.91,
           "buttocks": 1.003,
           "thighs": 0.769,
           "chest": 1.085,
           "arms": 0.99,
           "face": 0.887
          },
          "skin": {
           "veins": null,
           "tendons": null,
           "age": null,
           "scars": []
          }
         },
         "sculpt": {
          "layers": [
           {
            "name": "Layer 1",
            "k": 1,
            "d": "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"
           }
          ]
         },
         "posture": {
          "sway": -0.115,
          "lean": -0.032
         },
         "asym": {
          "arm": 0.008,
          "armW": -0.01
         }
        },
        "dog": null,
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": "civilian",
        "voice": null
       }
      },
      {
       "agent": "Kaya",
       "count": 1,
       "agentDef": {
        "name": "Kaya",
        "kind": "dog",
        "notes": "Search dog: finds people in buildings and rubble, sits and barks where they are.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "regular",
        "rank": "PVT",
        "kit": null,
        "skills": null,
        "looks": {
         "outfit": "#5b6347",
         "outfitAmount": 0,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "medium",
         "hair": "short",
         "hairColour": "#3a2a1c",
         "beard": "stubble",
         "age": 0.3,
         "tattoos": false,
         "chains": false,
         "ropes": false
        },
        "body": null,
        "dog": {
         "breed": "malinois",
         "size": 0.95,
         "markings": "none",
         "tracking": 0.9,
         "hunting": 0.2,
         "guarding": 0.5,
         "search": 0.95,
         "groom": null
        },
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": null,
        "voice": null
       }
      }
     ],
     "formation": {
      "shape": "line",
      "spacing": 1.6,
      "facing": 0
     },
     "behaviour": {
      "mode": "hold",
      "tactics": [
       "defend",
       "withdraw",
       "suppressFlank",
       "retreat",
       "word",
       "breach",
       "handSignals",
       "radioDiscipline"
      ],
      "route": [],
      "order": "loop",
      "vehicle": "none",
      "threat": [
       0,
       -20
      ],
      "flock": {
       "separation": 1.5,
       "alignment": 1,
       "cohesion": 1,
       "wander": 0.6,
       "speed": 8
      },
      "graze": {
       "moveOn": 25,
       "speed": 0.35
      },
      "follow": false,
      "flee": {
       "on": false,
       "at": 18,
       "to": 45
      },
      "drill": {
       "order": "form",
       "then": "advance",
       "after": 3,
       "skill": null
      }
     },
     "home": {
      "shape": "radius",
      "r": 25
     }
    },
    "animSets": {},
    "patrolPath": "",
    "patrolOrder": "loop",
    "patrolArea": "",
    "areaSweep": "random",
    "leash": 15
   },
   "x": 26,
   "z": 45,
   "rotation": 180
  },
  {
   "type": "agentGroup",
   "params": {
    "name": "Casualty",
    "groupId": "gmxi3g5w32",
    "kind": "squad",
    "side": "neutral",
    "unit": "Alpha",
    "threatX": 0,
    "threatZ": -20,
    "seed": 1,
    "def": {
     "id": "gmxi3g5w32",
     "name": "Casualty",
     "kind": "squad",
     "notes": "The farmer, down in his hall.",
     "side": "neutral",
     "unit": "Alpha",
     "members": [
      {
       "agent": "Jonas",
       "count": 1,
       "agentDef": {
        "name": "Jonas",
        "kind": "human",
        "notes": "The casualty: the farmer, hurt in a fall inside his house.",
        "nodeClips": null,
        "archetype": "soldier",
        "role": "rifleman",
        "skill": "recruit",
        "rank": "",
        "kit": {
         "primary": "none",
         "sidearm": "none",
         "armour": "none",
         "helmet": false,
         "pack": "none",
         "radio": "none",
         "medkit": "none",
         "frag": 0,
         "smoke": 0,
         "flash": 0,
         "knife": false,
         "torch": false
        },
        "skills": [
         "swim",
         "jump",
         "bicycle",
         "car"
        ],
        "looks": {
         "outfit": "#6a4f3a",
         "outfitAmount": 1,
         "garment": "none",
         "garmentColour": "#d9d4c4",
         "skin": "dark",
         "hair": "long",
         "hairColour": "#1e1611",
         "beard": "stubble",
         "age": 0.3,
         "tattoos": false,
         "chains": false,
         "ropes": false,
         "groom": {
          "v": 1,
          "regions": {
           "scalp": {
            "len": 0.22,
            "curl": 0.35
           }
          }
         },
         "cloth": {
          "v": 1,
          "g": [
           {
            "t": "shirt",
            "col": "#7a8aa0",
            "col2": "#3a4456",
            "print": "check",
            "s": [
             [
              0,
              1,
              1,
              6
             ],
             [
              0,
              7,
              1,
              0
             ],
             [
              0,
              3,
              1,
              4
             ],
             [
              0,
              5,
              1,
              2
             ],
             [
              2,
              0,
              0,
              2
             ],
             [
              2,
              1,
              1,
              5
             ],
             [
              2,
              4,
              2,
              2
             ],
             [
              3,
              0,
              0,
              6
             ],
             [
              3,
              1,
              1,
              1
             ],
             [
              3,
              4,
              3,
              2
             ],
             [
              4,
              0,
              2,
              3
             ],
             [
              4,
              3,
              4,
              1
             ],
             [
              5,
              0,
              3,
              3
             ],
             [
              5,
              3,
              5,
              1
             ],
             [
              6,
              2,
              0,
              0
             ],
             [
              7,
              2,
              1,
              7
             ],
             [
              6,
              1,
              7,
              3
             ],
             [
              6,
              3,
              7,
              1
             ]
            ]
           },
           {
            "t": "trousers",
            "mat": "denim",
            "col": "#34425a",
            "thick": 1.2,
            "s": [
             [
              0,
              1,
              1,
              4
             ],
             [
              0,
              3,
              1,
              2
             ],
             [
              2,
              3,
              3,
              0
             ],
             [
              2,
              1,
              3,
              2
             ],
             [
              0,
              4,
              2,
              0
             ],
             [
              1,
              1,
              3,
              3
             ]
            ]
           },
           {
            "t": "boots",
            "col": "#3b2c20"
           }
          ]
         }
        },
        "body": {
         "preset": "average",
         "head": 1,
         "neck": 1,
         "neckW": 1,
         "chest": 0.96,
         "waist": 0.94,
         "torsoW": 0.96,
         "shoulders": 0.94,
         "hips": 1,
         "upperArm": 1,
         "upperArmW": 0.88,
         "foreArm": 1,
         "foreArmW": 0.9,
         "hand": 1,
         "thigh": 1,
         "thighW": 0.88,
         "shin": 1,
         "shinW": 0.9,
         "foot": 1,
         "layers": {
          "muscle": {
           "neck": {
            "v": -0.55,
            "d": 0.1
           },
           "deltoids": {
            "v": -0.55,
            "d": 0.1
           },
           "chest": {
            "v": -0.7,
            "d": 0
           },
           "biceps": {
            "v": -0.55,
            "d": 0.1
           },
           "triceps": {
            "v": -0.55,
            "d": 0.1
           },
           "forearms": {
            "v": -0.55,
            "d": 0.1
           },
           "lats": {
            "v": -0.55,
            "d": 0.1
           },
           "abs": {
            "v": -0.55,
            "d": 0.1
           },
           "glutes": {
            "v": -0.55,
            "d": 0.1
           },
           "quads": {
            "v": -0.55,
            "d": 0.1
           },
           "hamstrings": {
            "v": -0.55,
            "d": 0.1
           },
           "calves": {
            "v": -0.55,
            "d": 0.1
           }
          },
          "fat": {
           "total": 0.23,
           "belly": 1.45,
           "hips": 1,
           "buttocks": 1,
           "thighs": 1,
           "chest": 1.3,
           "arms": 1.2,
           "face": 1.2
          },
          "skin": {
           "veins": 0.5,
           "tendons": null,
           "age": 0.9,
           "scars": []
          }
         },
         "posture": {
          "stoop": 0.65,
          "head": 0.4
         }
        },
        "dog": null,
        "animal": null,
        "vehicle": null,
        "anim": null,
        "sculpt": "civilian",
        "voice": null
       }
      }
     ],
     "formation": {
      "shape": "line",
      "spacing": 1,
      "facing": 0
     },
     "behaviour": {
      "mode": "hold",
      "tactics": [
       "defend",
       "withdraw",
       "suppressFlank",
       "retreat",
       "word",
       "breach",
       "handSignals",
       "radioDiscipline"
      ],
      "route": [],
      "order": "loop",
      "vehicle": "none",
      "threat": [
       0,
       -20
      ],
      "flock": {
       "separation": 1.5,
       "alignment": 1,
       "cohesion": 1,
       "wander": 0.6,
       "speed": 8
      },
      "graze": {
       "moveOn": 25,
       "speed": 0.35
      },
      "follow": false,
      "flee": {
       "on": false,
       "at": 18,
       "to": 45
      },
      "drill": {
       "order": "form",
       "then": "advance",
       "after": 3,
       "skill": null
      }
     },
     "home": {
      "shape": "radius",
      "r": 25
     }
    },
    "animSets": {},
    "patrolPath": "",
    "patrolOrder": "loop",
    "patrolArea": "",
    "areaSweep": "random",
    "leash": 15
   },
   "x": 24,
   "z": 31,
   "rotation": 0
  },
  {
   "type": "camera",
   "params": {
    "name": "Cam 1 · the yard",
    "lens": "35 mm",
    "focal": 32,
    "sensor": "Super 35",
    "letterbox": "lens",
    "dof": true,
    "fstop": 4,
    "focus": 12.12,
    "focusMode": "manual",
    "autoExposure": true,
    "iso": 800,
    "shutter": 180,
    "fps": 24,
    "exposure": 0,
    "vision": "normal",
    "whiteBalance": 6500,
    "tint": 0,
    "grade": "Warm",
    "gradeAmount": 1,
    "grain": 0.12,
    "vignette": 0.35,
    "chromatic": 0.1,
    "distortion": 0,
    "bloom": 0.5,
    "streaks": 0,
    "shake": 0,
    "style": "none",
    "styleAmount": 1,
    "flare": 0,
    "flareKind": "lens",
    "motionBlur": "velocity",
    "look": "point",
    "roll": 0,
    "framing": "centre",
    "frameX": 0,
    "frameY": 0,
    "lookLag": 0.15,
    "move": "dolly",
    "subject": "none",
    "subjectIndex": 1,
    "travel": 3,
    "duration": 6,
    "moveEase": "easeInOut",
    "radius": 8,
    "height": 2,
    "speed": 20,
    "side": 0,
    "lag": 0.4,
    "cutAways": "",
    "cutRadius": 15,
    "pathTiming": "speed",
    "pathSpeed": 5,
    "pathEnd": "loop",
    "pathStart": 0,
    "pathDelay": 0,
    "pathLookAhead": 0,
    "pathBank": 0,
    "path": "spline",
    "keyEffects": false
   },
   "x": 33,
   "z": 47,
   "y": 2.2,
   "rotation": 0,
   "aimPoint": [
    26.5,
    1.8,
    37
   ]
  },
  {
   "type": "camera",
   "params": {
    "name": "Cam 2 · the door",
    "lens": "35 mm",
    "focal": 45,
    "sensor": "Super 35",
    "letterbox": "lens",
    "dof": true,
    "fstop": 4,
    "focus": 5.74,
    "focusMode": "manual",
    "autoExposure": true,
    "iso": 800,
    "shutter": 180,
    "fps": 24,
    "exposure": 0,
    "vision": "normal",
    "whiteBalance": 6500,
    "tint": 0,
    "grade": "Warm",
    "gradeAmount": 1,
    "grain": 0.12,
    "vignette": 0.35,
    "chromatic": 0.1,
    "distortion": 0,
    "bloom": 0.5,
    "streaks": 0,
    "shake": 0,
    "style": "none",
    "styleAmount": 1,
    "flare": 0,
    "flareKind": "lens",
    "motionBlur": "velocity",
    "look": "point",
    "roll": 0,
    "framing": "centre",
    "frameX": 0,
    "frameY": 0,
    "lookLag": 0.15,
    "move": "static",
    "subject": "none",
    "subjectIndex": 1,
    "travel": 5,
    "duration": 6,
    "moveEase": "easeInOut",
    "radius": 8,
    "height": 2,
    "speed": 20,
    "side": 0,
    "lag": 0.4,
    "cutAways": "",
    "cutRadius": 15,
    "pathTiming": "speed",
    "pathSpeed": 5,
    "pathEnd": "loop",
    "pathStart": 0,
    "pathDelay": 0,
    "pathLookAhead": 0,
    "pathBank": 0,
    "path": "spline",
    "keyEffects": false
   },
   "x": 29.6,
   "z": 38.2,
   "y": 1.6,
   "rotation": 0,
   "aimPoint": [
    26.8,
    1.9,
    33.4
   ]
  },
  {
   "type": "camera",
   "params": {
    "name": "Cam 3 · the hall",
    "lens": "35 mm",
    "focal": 28,
    "sensor": "Super 35",
    "letterbox": "lens",
    "dof": true,
    "fstop": 4,
    "focus": 5.33,
    "focusMode": "manual",
    "autoExposure": true,
    "iso": 800,
    "shutter": 180,
    "fps": 24,
    "exposure": 0,
    "vision": "normal",
    "whiteBalance": 6500,
    "tint": 0,
    "grade": "Warm",
    "gradeAmount": 1,
    "grain": 0.12,
    "vignette": 0.35,
    "chromatic": 0.1,
    "distortion": 0,
    "bloom": 0.5,
    "streaks": 0,
    "shake": 0.15,
    "style": "none",
    "styleAmount": 1,
    "flare": 0,
    "flareKind": "lens",
    "motionBlur": "velocity",
    "look": "point",
    "roll": 0,
    "framing": "centre",
    "frameX": 0,
    "frameY": 0,
    "lookLag": 0.15,
    "move": "static",
    "subject": "none",
    "subjectIndex": 1,
    "travel": 5,
    "duration": 6,
    "moveEase": "easeInOut",
    "radius": 8,
    "height": 2,
    "speed": 20,
    "side": 0,
    "lag": 0.4,
    "cutAways": "",
    "cutRadius": 15,
    "pathTiming": "speed",
    "pathSpeed": 5,
    "pathEnd": "loop",
    "pathStart": 0,
    "pathDelay": 0,
    "pathLookAhead": 0,
    "pathBank": 0,
    "path": "spline",
    "keyEffects": false
   },
   "x": 27.6,
   "z": 36.2,
   "y": 1.6,
   "rotation": 0,
   "aimPoint": [
    25.4,
    2.6,
    31.4
   ]
  },
  {
   "type": "camera",
   "params": {
    "name": "Cam 4 · out",
    "lens": "35 mm",
    "focal": 40,
    "sensor": "Super 35",
    "letterbox": "lens",
    "dof": true,
    "fstop": 4,
    "focus": 6.65,
    "focusMode": "manual",
    "autoExposure": true,
    "iso": 800,
    "shutter": 180,
    "fps": 24,
    "exposure": 0,
    "vision": "normal",
    "whiteBalance": 6500,
    "tint": 0,
    "grade": "Warm",
    "gradeAmount": 1,
    "grain": 0.12,
    "vignette": 0.35,
    "chromatic": 0.1,
    "distortion": 0,
    "bloom": 0.5,
    "streaks": 0,
    "shake": 0,
    "style": "none",
    "styleAmount": 1,
    "flare": 0,
    "flareKind": "lens",
    "motionBlur": "velocity",
    "look": "point",
    "roll": 0,
    "framing": "centre",
    "frameX": 0,
    "frameY": 0,
    "lookLag": 0.15,
    "move": "truck",
    "subject": "none",
    "subjectIndex": 1,
    "travel": -2,
    "duration": 6,
    "moveEase": "easeInOut",
    "radius": 8,
    "height": 2,
    "speed": 20,
    "side": 0,
    "lag": 0.4,
    "cutAways": "",
    "cutRadius": 15,
    "pathTiming": "speed",
    "pathSpeed": 5,
    "pathEnd": "loop",
    "pathStart": 0,
    "pathDelay": 0,
    "pathLookAhead": 0,
    "pathBank": 0,
    "path": "spline",
    "keyEffects": false
   },
   "x": 30.5,
   "z": 40.5,
   "y": 1.7,
   "rotation": 0,
   "aimPoint": [
    26.4,
    1.9,
    35.5
   ]
  }
 ],
 "view": {
  "camera": [
   42,
   9,
   46
  ],
  "target": [
   28,
   1,
   28
  ]
 },
 "movie": {
  "version": 2,
  "active": 0,
  "sequences": [
   {
    "name": "Main",
    "clips": [
     {
      "camera": "Cam 1 · the yard",
      "start": 0,
      "dur": 5,
      "from": 0,
      "transition": "cut",
      "tdur": 0.6
     },
     {
      "camera": "Cam 2 · the door",
      "start": 5,
      "dur": 4,
      "from": 0,
      "transition": "cut",
      "tdur": 0.6
     },
     {
      "camera": "Cam 3 · the hall",
      "start": 9,
      "dur": 9,
      "from": 0,
      "transition": "dissolve",
      "tdur": 0.6
     },
     {
      "camera": "Cam 4 · out",
      "start": 18,
      "dur": 12,
      "from": 0,
      "transition": "cut",
      "tdur": 0.6
     }
    ],
    "clock": "movie",
    "simSpeed": 1,
    "fadeIn": 0.5,
    "fadeOut": 1,
    "restart": true,
    "script": {
     "look": {
      "grade": "Warm",
      "grain": 0.12,
      "vignette": 0.35
     },
     "beats": [
      {
       "id": "arrive",
       "title": "The search",
       "dur": 9,
       "cues": [
        {
         "at": 0,
         "do": [
          {
           "act": "put",
           "who": "Jonas",
           "at": [
            24.6,
            0.25,
            31.4
           ],
           "anim": "downed",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "put",
           "who": "Lena",
           "at": [
            26,
            1.75,
            42
           ],
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "put",
           "who": "Tom",
           "at": [
            24.4,
            1.75,
            42.4
           ],
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "put",
           "who": "Ravi",
           "at": [
            27.6,
            1.75,
            42.4
           ],
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "put",
           "who": "Ines",
           "at": [
            29,
            1.75,
            43
           ],
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "put",
           "who": "Kaya",
           "at": [
            26.8,
            1.75,
            41.4
           ],
           "anim": "stand",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "say",
           "who": "Lena",
           "name": "Lena",
           "text": "Kaya — search!"
          },
          {
           "act": "run",
           "who": "Kaya",
           "to": [
            [
             26.8,
             1.75,
             36.4
            ]
           ],
           "speed": 3.2,
           "anim": "sniff"
          },
          {
           "act": "walk",
           "who": "Lena",
           "to": [
            [
             26,
             1.75,
             36
            ]
           ],
           "speed": 1.5,
           "anim": "signalMove",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "walk",
           "who": "Tom",
           "to": [
            [
             24.6,
             1.75,
             37
            ]
           ],
           "speed": 1.4,
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "walk",
           "who": "Ravi",
           "to": [
            [
             27.5,
             1.75,
             37.2
            ]
           ],
           "speed": 1.4,
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          },
          {
           "act": "walk",
           "who": "Ines",
           "to": [
            [
             29.6,
             1.75,
             41
            ]
           ],
           "speed": 1.3,
           "anim": "radio",
           "face": [
            27,
            0.25,
            33.6
           ]
          }
         ]
        },
        {
         "at": 3,
         "do": [
          {
           "act": "walk",
           "who": "Kaya",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             25.4,
             0.25,
             31.4
            ]
           ],
           "speed": 2.2,
           "anim": "bark",
           "face": [
            24.6,
            0.25,
            31.4
           ]
          }
         ]
        },
        {
         "at": 6.5,
         "do": [
          {
           "act": "say",
           "who": "Ines",
           "name": "Ines",
           "text": "Control, the dog has a find. Ground floor, the hall."
          }
         ]
        }
       ]
      },
      {
       "id": "found",
       "title": "First aid",
       "dur": 9,
       "cues": [
        {
         "at": 0,
         "do": [
          {
           "act": "walk",
           "who": "Lena",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             25.4,
             0.25,
             32.1
            ]
           ],
           "speed": 2.4,
           "anim": "firstAid",
           "face": [
            24.6,
            0.25,
            31.4
           ]
          },
          {
           "act": "walk",
           "who": "Tom",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             26.3,
             0.25,
             31.7
            ]
           ],
           "speed": 2.2,
           "anim": "crouch",
           "face": [
            24.6,
            0.25,
            31.4
           ]
          },
          {
           "act": "walk",
           "who": "Ravi",
           "to": [
            [
             27.8,
             0.25,
             34.4
            ]
           ],
           "speed": 1.6,
           "anim": "idle",
           "face": [
            27,
            0.25,
            33.6
           ]
          }
         ]
        },
        {
         "at": 2.5,
         "do": [
          {
           "act": "put",
           "who": "Kaya",
           "at": [
            24.5,
            0.25,
            30.799999999999997
           ],
           "anim": "sit",
           "face": [
            24.6,
            0.25,
            31.4
           ]
          },
          {
           "act": "say",
           "who": "Lena",
           "name": "Lena",
           "text": "Good girl. He’s breathing — bleeding from the leg."
          }
         ]
        }
       ]
      },
      {
       "id": "out",
       "title": "Out of the house",
       "dur": 12,
       "cues": [
        {
         "at": 0,
         "do": [
          {
           "act": "play",
           "who": "Tom",
           "clip": "liftCasualty",
           "dur": 2.6
          },
          {
           "act": "play",
           "who": "Jonas",
           "clip": "lifted",
           "dur": 2.6
          },
          {
           "act": "say",
           "who": "Tom",
           "name": "Tom",
           "text": "Got him. Moving."
          }
         ]
        },
        {
         "at": 2.6,
         "do": [
          {
           "act": "walk",
           "who": "Tom",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             26.4,
             1.75,
             38.6
            ]
           ],
           "speed": 1.1,
           "gait": "fireCarry",
           "anim": "putDownCasualty"
          },
          {
           "act": "walk",
           "who": "Jonas",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             26.4,
             1.75,
             38.6
            ]
           ],
           "speed": 1.1,
           "gait": "carried",
           "anim": "downed"
          },
          {
           "act": "walk",
           "who": "Lena",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             27.4,
             1.75,
             39.2
            ]
           ],
           "speed": 1.1,
           "anim": "firstAid",
           "face": [
            26.4,
            1.75,
            38.6
           ]
          },
          {
           "act": "walk",
           "who": "Kaya",
           "to": [
            [
             27,
             0.25,
             33.6
            ],
            [
             26.8,
             1.75,
             36.4
            ]
           ],
           "speed": 1.3,
           "anim": "sit"
          }
         ]
        },
        {
         "at": 9,
         "do": [
          {
           "act": "say",
           "who": "Ines",
           "name": "Ines",
           "text": "Casualty out. All of the team out."
          }
         ]
        }
       ]
      }
     ]
    }
   }
  ]
 }
};
