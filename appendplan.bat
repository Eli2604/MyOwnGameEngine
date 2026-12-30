@echo off
echo. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo ## Review: nails and beard regions on new objects (P0) >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo Nails and beard/moustache regions are not painted on the mesh. They are derived from rig and sculpt data: >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo - Nails: markNails needs userData.digitsRigid on the hand mesh; nail frames come from SC.HANDS and HAND_RULES.nails. A new hand mesh must carry digitsRigid and the hand rules. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo - Beard/moustache: beardCardsOnIct builds cards from the head geometry (vertices, normals, index) plus the groom rules (G) and a jawLine boundary. A new head mesh must provide that geometry and the jaw line. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"
echo To review: document this for authors of new objects so the regions are not hand-painted. >> "C:\Users\eli_v\Documents\VS Code Projects\MyOwnGameEngine\docs\plans\PLAN.md"