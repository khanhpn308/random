const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric'
});
const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
});

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function playerCell(player, gender) {
  const cell = node('div', 'history-player history-player--' + gender);
  const badge = node('span', 'history-player__badge', gender === 'male' ? 'NAM' : 'NỮ');
  badge.setAttribute('aria-hidden', 'true');
  const name = node('strong', 'history-player__name', player?.name || 'Không rõ tên');
  cell.append(badge, name);
  return cell;
}

function emptyRow() {
  const row = node('li', 'history-empty');
  const marker = node('span', 'history-empty__marker', '+');
  marker.setAttribute('aria-hidden', 'true');
  const copy = node('div', 'history-empty__copy');
  copy.append(
    node('strong', '', 'CHƯA CÓ CẶP NÀO ĐƯỢC XÁC NHẬN'),
    node('span', '', 'Kết quả sẽ xuất hiện tại đây sau khi hoàn tất lượt ghép đôi.')
  );
  row.append(marker, copy);
  return row;
}

export function renderHistoryRows(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return [emptyRow()];

  return entries.map((entry, index) => {
    const number = Number.isSafeInteger(entry.number) ? entry.number : index + 1;
    const row = node('li', 'history-record');

    const round = node('div', 'history-record__index');
    round.append(
      node('span', 'history-record__index-label', 'LƯỢT'),
      node('strong', 'history-record__index-number', '#' + String(number).padStart(2, '0'))
    );

    const pair = node('div', 'history-record__pair');
    const connector = node('span', 'history-record__connector', '+');
    connector.setAttribute('aria-hidden', 'true');
    pair.append(playerCell(entry.male, 'male'), connector, playerCell(entry.female, 'female'));

    const meta = node('div', 'history-record__meta');
    const time = node('time', 'history-record__time');
    const confirmedAt = typeof entry.confirmedAt === 'string' ? new Date(entry.confirmedAt) : null;
    if (confirmedAt && Number.isFinite(confirmedAt.getTime())) {
      time.dateTime = confirmedAt.toISOString();
      time.append(
        node('span', 'history-record__date', dateFormatter.format(confirmedAt)),
        node('strong', 'history-record__clock', timeFormatter.format(confirmedAt))
      );
    } else {
      time.append(
        node('span', 'history-record__date', 'THỜI GIAN'),
        node('strong', 'history-record__clock', '—')
      );
    }
    const status = node('span', 'history-record__status', 'ĐÃ XÁC NHẬN');
    meta.append(time, status);
    row.append(round, pair, meta);
    return row;
  });
}
