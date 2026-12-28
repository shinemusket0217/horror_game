// 개발자 모드: H 패널, 테스트 키(L K T N G), 주소 뒤의 ?floor= ?cut= ?intro= ?team= ?date= 는 이때만 듣는다.
//   ?dev=비밀단어 로 한 번 들어오면 이 브라우저가 기억한다. ?dev=0 이면 다시 잠근다 (플레이어 화면을 볼 때)
//   내 컴퓨터에서 연 것(localhost)은 처음부터 개발자 모드다
// 단어는 여기 적지 않고 해시만 둔다. 바꾸려면: printf 'chapter1:새단어' | sha256sum
// (코드가 공개되어 있으니 완전한 잠금은 아니다. 보통의 플레이어가 우연히 들어오지 못하게 할 뿐이다)
const KEY = '8a5888f32d0fc4ca5b48b8da2e7aacf319bc9ddedccdcf70a0deac264a9c58bb';
const SLOT = 'horror.dev', asked = new URLSearchParams(location.search);
const read = () => { try { return localStorage.getItem(SLOT); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(SLOT, v); } catch { /* 저장을 막아 둔 브라우저: 이번에만 */ } };
async function right(word) {
  try {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('chapter1:' + word));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('') === KEY;
  } catch { return false; }
}

let word = read();
const given = asked.get('dev');
export let fresh = false;      // 방금 비밀 단어로 들어왔다
if (given !== null) {
  if (given === '0') write(word = '0');
  else if (await right(given)) { write(word = given); fresh = true; }
  asked.delete('dev');         // 주소를 그대로 복사해 줘도 단어가 새지 않게
  const rest = asked.toString();
  history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
}
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const DEV = word !== '0' && (local || !!word && await right(word));
export const params = DEV ? asked : new URLSearchParams();
document.body.classList.toggle('dev', DEV);
