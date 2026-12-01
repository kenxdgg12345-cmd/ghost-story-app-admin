'use strict';
// รายการเรื่องที่เป็นคลิป: ไฟล์วิดีโออยู่ในโฟลเดอร์ videos/ (ชื่อไฟล์ใน file ต้องตรงกัน)
// เพิ่มเรื่อง/ตอนใหม่: วางไฟล์ .mp4 ใน videos/ แล้วเพิ่มรายการที่นี่ เริ่มเซิร์ฟเวอร์ใหม่
// duration = ความยาวเป็นวินาที (ใช้ตรวจค่าตำแหน่งที่ดูค้าง)
module.exports = [
  {
    title: 'ใช่แม่จริงๆหรอ',
    summary: 'เรื่องผีแบบคลิปแนวตั้ง 4 ตอน ดูต่อเนื่องได้ เล่นต่อจากตำแหน่งที่ดูค้างไว้',
    emoji: '👻', age: '', color: '#3a1d2e', poster: 'story-1.jpg', releaseDays: 0,
    episodes: [
      { title: 'ตอนที่ 1', file: 'story-1-ep-1.mp4', duration: 167 },
      { title: 'ตอนที่ 2', file: 'story-1-ep-2.mp4', duration: 199 },
      { title: 'ตอนที่ 3', file: 'story-1-ep-3.mp4', duration: 123 },
      { title: 'ตอนที่ 4', file: 'story-1-ep-4.mp4', duration: 271 }
    ]
  },
  {
    title: 'กระสือยายติ๋ม',
    summary: 'เรื่องผีแบบคลิปแนวตั้ง 2 ตอน ดูต่อเนื่องได้ เล่นต่อจากตำแหน่งที่ดูค้างไว้',
    emoji: '👻', age: '', color: '#1d2a3a', poster: 'story-2.jpg', releaseDays: 0,
    episodes: [
      { title: 'ตอนที่ 1', file: 'story-2-ep-1.mp4', duration: 129 },
      { title: 'ตอนที่ 2', file: 'story-2-ep-2.mp4', duration: 98 }
    ]
  },
  {
    title: 'ใครอยู่ในครัวตอนตี 3',
    summary: 'เรื่องผีแบบคลิปแนวตั้ง 3 ตอน ดูต่อเนื่องได้ เล่นต่อจากตำแหน่งที่ดูค้างไว้',
    emoji: '👻', age: '', color: '#3a2a1d', poster: 'story-3.jpg', releaseDays: 0,
    episodes: [
      { title: 'ตอนที่ 1', file: 'story-3-ep-1.mp4', duration: 74 },
      { title: 'ตอนที่ 2', file: 'story-3-ep-2.mp4', duration: 77 },
      { title: 'ตอนที่ 3', file: 'story-3-ep-3.mp4', duration: 79 }
    ]
  },
  {
    title: 'ยายเปลี่ยนไป',
    summary: 'เรื่องผีแบบคลิปแนวตั้ง 2 ตอน ดูต่อเนื่องได้ เล่นต่อจากตำแหน่งที่ดูค้างไว้',
    emoji: '👻', age: '', color: '#2a1d3a', poster: 'story-4.jpg', releaseDays: 0,
    episodes: [
      { title: 'ตอนที่ 1', file: 'story-4-ep-1.mp4', duration: 61 },
      { title: 'ตอนที่ 2', file: 'story-4-ep-2.mp4', duration: 73 }
    ]
  }
];
