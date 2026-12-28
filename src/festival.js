// 축제 날짜 = 1학년부 도어락 비밀번호. 게임을 열 때마다 이 중 하나로 정해지고, 게시판 포스터에 적힌다 (모두 금요일로 적는다)
// 확인할 때는 주소 뒤에 ?date=1024 처럼 붙이면 그 날짜가 된다
import { params } from './dev.js';
const DATES = [[10, 17], [10, 24], [10, 31], [11, 7], [11, 14], [11, 21]];
const two = (n) => String(n).padStart(2, '0');
const asked = params.get('date');
const [month, day] = DATES.find(([m, d]) => two(m) + two(d) === asked) || DATES[Math.floor(Math.random() * DATES.length)];
export const FESTIVAL = { month, day, code: two(month) + two(day) };

// 자치실 컴퓨터의 메신저 대화. A = 이 컴퓨터를 쓰던 학생(오른쪽), B = 상대(왼쪽)
export const CHAT = [
  ['A', '이번 축제 포스터 다 됐어?'],
  ['B', 'ㅇㅇ 방금 1학년부 앞 게시판에 붙이고 옴'],
  ['A', '오 수고 미술 교과실에서 빌린 거 다 갖다놨지?'],
  ['B', '물감이랑 붓 다 반납함'],
  ['A', '열쇠는?'],
  ['B', '1학년부에 반납했어. 근데 거기 비번 바뀌었더라'],
  ['A', '헐 그럼 어떻게 들어감'],
  ['B', '쌤이 알려줌. 이번 축제 날짜래'],
];
