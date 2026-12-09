import React from 'react';
import { Image, View } from 'react-native';
import { photoUrl, Punch } from '@/lib/api';
import { QueuedPunch } from '@/lib/queue';
import { hhmm } from '@/lib/time';
import { Badge, s, T } from './ui';
import { fmtM } from '@/lib/time';

export function StatusBadge({ status, queued }: { status?: Punch['status']; queued?: boolean }) {
  if (queued) return <Badge kind="warn">Lưu tạm</Badge>;
  if (status === 'pending') return <Badge kind="info">Chờ duyệt</Badge>;
  if (status === 'rejected') return <Badge kind="bad">Từ chối</Badge>;
  if (status === 'approved') return <Badge kind="ok">Đã duyệt</Badge>;
  return <Badge kind="ok">Hợp lệ</Badge>;
}

export function PunchRow({ p, last }: { p: Punch; last?: boolean }) {
  const where = [p.distanceM != null ? 'cách ' + fmtM(p.distanceM) : 'không có vị trí', p.wifiSsid || (p.method === 'wifi' ? 'wifi công ty' : 'không wifi')].join(' · ');
  return (
    <View style={[s.tl, last && { borderBottomWidth: 0 }]}>
      {p.hasPhoto ? <Image source={{ uri: photoUrl(p.id) }} style={{ width: 44, height: 54, borderRadius: 8, backgroundColor: '#e2e8f0' }} /> : <View style={{ width: 44, height: 54, borderRadius: 8, backgroundColor: '#e2e8f0' }} />}
      <View style={{ flex: 1 }}>
        <T b>{p.type === 'in' ? 'Vào ca' : 'Ra ca'} · {p.time}{p.offline ? ' (gửi chậm)' : ''}</T>
        <T small muted>{where}</T>
        {p.note ? <T small muted numberOfLines={2}>Lý do: {p.note}</T> : null}
        {p.status === 'rejected' && p.reviewReason ? <T small style={{ color: '#dc2626' }}>Từ chối: {p.reviewReason}</T> : null}
      </View>
      <StatusBadge status={p.status} />
    </View>
  );
}

export function QueuedRow({ q, last }: { q: QueuedPunch; last?: boolean }) {
  return (
    <View style={[s.tl, last && { borderBottomWidth: 0 }]}>
      <Image source={{ uri: q.photoUri }} style={{ width: 44, height: 54, borderRadius: 8, backgroundColor: '#e2e8f0' }} />
      <View style={{ flex: 1 }}>
        <T b>{q.data.type === 'in' ? 'Vào ca' : 'Ra ca'} · {hhmm(new Date(q.data.clientAt || q.createdAt))}</T>
        <T small muted>Chưa gửi · sẽ tự gửi khi có mạng</T>
      </View>
      <StatusBadge queued />
    </View>
  );
}
