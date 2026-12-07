# diorama-engine

복셀 디오라마 RPG를 웹(three.js)에서 만들기 위한 재사용 엔진입니다. 렌더링과 무관한 게임 로직(전투, 위임, 장비, 대화, 이동)은 순수 JS 모듈이라 화면 없이 테스트됩니다. MIT 라이선스.

- 데모 게임: **샤드 아일즈** https://sigco3111.github.io/shard-isles/ (저장소 [shard-isles](https://github.com/sigco3111/shard-isles))
- 데이터 검증·에디터 도구: [diorama-tools](https://github.com/sigco3111/diorama-tools)
- 버전: 엔진 0.0.2, 스키마 0. 아직 초기 단계이며 API가 바뀔 수 있습니다.

## 스크린샷 (샤드 아일즈에서 실제 구동한 화면)

| 필드와 대화 | 모바일 전투 | 전투 위임 설정 | 장비 창 |
|---|---|---|---|
| ![field](docs/screens/field-dialogue.jpg) | ![battle](docs/screens/battle-mobile.jpg) | ![auto](docs/screens/auto-settings.jpg) | ![equip](docs/screens/equipment.jpg) |

## 기능

| 영역 | 내용 | 파일 |
|---|---|---|
| 복셀 렌더링 | 복셀 그리드, 면 병합 메셔, 청크 분할(경계에서 이음새 없음, 청크 단위 재빌드), 가려진 유닛 디더 처리 | `src/render/voxel/` |
| 스프라이트 | 방향 2개짜리 빌보드 액터, 시트 매니페스트 검증, 카메라가 돌아도 좌우 방향이 뒤집히지 않는 바라보기 | `src/render/sprite/` |
| 필드 | 복셀 충돌 이동(걷기/단차/낙하), 대화 트리와 검증 | `src/gameplay/` |
| ATB 전투 | 시드 고정 난수로 재현 가능, 공격/기술/아이템/방어/도망, 속성 약점·저항, 상태 이상(둔화·가속·독 등), 한계돌파 게이지, 이벤트 스트림 | `src/battle/atb.js` |
| 전투 위임 | 전투를 자동으로 진행하는 정책 엔진. 프리셋(균형, 절약, 총력, 안전)과 MP 사용, 아이템, 회복 기준, 대상 우선순위, 한계돌파, 도망, 캐릭터별 수동 지정 | `src/battle/auto.js` |
| 장비 | 무기/방어구/부적 슬롯, 능력치 가산, 목적별(균형/공격/방어) 점수, "한 번에 추천" 최적화(장비를 가장 덕 보는 캐릭터에게 우선 배정, 같은 장비는 한 명만) | `src/battle/equip.js` |
| 데이터 스키마 | 캐릭터, 적, 스킬, 아이템, 대사, 월드의 JSON 스키마와 가벼운 검증기 | `schemas/`, `src/core/schema.js` |

## 사용법

```
npm install
npm test
```

```js
import { createBattle, mulberry32, autoStep, PRESETS, optimize, withGear } from 'diorama-engine';

// 장비 반영 + 전투 생성
const stats = withGear(character.stats, equipped['hero'], GEAR);
const battle = createBattle({ units, skills, items, rng: mulberry32(1) });

// 전투 위임: 일정 간격으로 호출하면 준비된 유닛의 행동을 정책대로 결정해 실행
autoStep(battle, PRESETS.balanced, { skills, items });

// 장비 한 번에 추천
const loadout = optimize(partyUnits, ownedGearCounts, GEAR, { goal: 'balanced' });
```

세 모듈 모두 화면에 의존하지 않으므로 헤드리스로 돌려 수치를 검증할 수 있습니다. `three`는 peerDependency(^0.170)입니다.

## 검증 현황

- `npm test`: 단위 테스트 24개 통과(ATB 전투, 위임 정책, 장비 최적화, 메셔, 스키마).
- 위임 정책은 샤드 아일즈의 브라우저 자동 전투로 확인했습니다. 일반 전투 3개 세트는 모두 승리했고 MP 사용량이 정책별로 달라지는 것(절약 14, 균형 21~25, 총력 21~24)을 측정했습니다. 헤드리스 속도 기준 수치이며 실기기 수치가 아닙니다.
- 아직 없음: 소환, 월드맵 이동 규칙, 컷신 스크립트, 세이브 마이그레이션(설계만 있음).

## 구조

```
src/
  core/schema.js        JSON 스키마 검증
  render/voxel/         mesher, chunks, occlusion
  render/sprite/        billboard, manifest
  render/stage.js       three 씬, 카메라, 렌더 루프 준비
  gameplay/             walker(이동 충돌), dialogue(대화)
  battle/               atb, auto(위임), equip(장비)
schemas/                character, enemy, skill, item, dialogue, world
test/                   node --test
```

## 라이선스와 출처

MIT. 일부 코드는 같은 작성자의 MIT 저장소에서 가져왔습니다: 메셔는 od-lore-diorama, 빌보드 접근은 od-defense, 가림 디더는 od-lore-diorama. 렌더러 일부는 앞으로 Emberwatch(원작 Cinderwatch, kevintngo, MIT)에서 옮길 예정이며 옮길 때 원저작자 고지를 유지합니다. 자세한 내용은 [NOTICE](NOTICE)를 보세요.
