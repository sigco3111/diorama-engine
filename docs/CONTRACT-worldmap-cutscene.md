# 월드맵 / 컷신 데이터 계약 (diorama-engine 0.0.2 위에 추가, 기존 파일 수정 없음)

## 월드맵 (data/world/*.json, 기존 world.schema 호환, 추가 필드는 모두 선택)
- world.start: 시작 노드 id (기본 첫 노드)
- node.locked: true면 잠금 시작
- node.unlock: { flags?: [], visited?: [] } 모두 만족하면 자동 해금
- node.links[i]: "id" 또는 { "to": "id", "flag": "seam_x" }  (이음 링크: 플래그가 서야 통과, 양방향, 어느 쪽에 선언해도 적용)
- API: createWorldMap(world, saved?) -> current, neighbors(), path(to), why(to) (unknown|locked|unreachable|same|null), canTravel, travel(to) -> {ok,path,first}|{ok:false,reason}, unlock(id), setFlag(f), isUnlocked, hasVisited, hasFlag, on(fn), serialize()
- 저장 형태(통합 담당이 세이브에 넣을 JSON): { current, unlocked[], visited[], flags[] }
- 이벤트: travel{from,to,path,first}, unlock{node}, flag{flag}
- checkWorldMap(world) -> 오류 문자열 배열 (CI용)

## 컷신 (data/cutscenes/<id>.json, 스키마 schemas/cutscene.schema.json, 콘텐츠 담당 소유)
{ "id": "...", "skippable": true, "steps": [ ... ] }
- dialogue: { type, ref:"gunner" } (data/dialogue/*.json 기존 형식 그대로, opts.dialogues로 주입) 또는 { dialogue:{...} }
- camera: { to:{pos?,target?,zoom?}, duration?(초, 0=컷), ease?:linear|in|out|inout, async? }
- wait: { duration }
- actor: { actor, action:move|anim|show|hide|face, args?, duration?, async? }  (엔진은 이벤트만 내보내고 실행은 호스트)
- set {flag} / unlock {node} / emit {name,data?} / parallel {steps[]}
- API: createCutscene(script,{dialogues,camera,nodes}) -> tick(dt), advance(choiceIndex?), skip(), node, step, camera, done, on(fn)
- 이벤트: step-start, step-end, dialogue{node}, choice{node,index}, camera{camera}, actor, set{flag}, unlock{node}, emit{name,data}, end{skipped,flags}
- 호스트 연결: set -> worldmap.setFlag, unlock -> worldmap.unlock, camera -> 스테이지 카메라, dialogue -> 기존 대화창
- skip(): 남은 set/unlock/emit을 순서대로 적용, 카메라는 마지막 목표로 이동 후 end{skipped:true}
- checkCutscene(script,{dialogues,nodes}) -> 오류 배열 (생성 시에도 검증, 실패하면 throw)

## index.js 패치 (통합 담당 적용, patch 파일 참조)
## 세계관 메모: 이음 링크=조각섬을 잇는 이음(seam flag), 공백은 이음이 풀릴 때 나타나는 노드를 unlock/flag로 표현.
