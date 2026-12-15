function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function playerCell(player, gender) {
  const cell = node('div', 'history-player history-player--' + gender);
  const name = node('strong', 'history-player__name', player?.name || 'Không rõ tên');
  cell.append(name);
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

    row.append(round, pair);
    return row;
  });
}
