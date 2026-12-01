# แผนภาพ ERD — ห้องเล่าผี

ตัวอย่างตามองค์ประกอบ 3 อย่างของ ERD: เอนทิตี, แอดทริบิวต์, ความสัมพันธ์ (1:1, 1:N, N:M)

```mermaid
erDiagram
    users ||--o| user_profiles : "1:1 มีโปรไฟล์"
    users ||--o{ demo_orders : "1:N สั่งซื้อแพ็กเกจ"
    stories ||--o{ episodes : "1:N มีหลายตอน (คลิป)"
    users ||--o{ favorites : "N:M (ผ่าน favorites)"
    stories ||--o{ favorites : "N:M (ผ่าน favorites)"
    users ||--o{ progress : "N:M (ผ่าน progress)"
    stories ||--o{ progress : "N:M (ผ่าน progress)"

    users {
        int id PK
        text username UK
        text password_hash
        text email UK
        text google_sub UK
        int plan
        text created_at
    }
    user_profiles {
        int user_id PK, FK
        text display_name
        text phone
        text updated_at
    }
    stories {
        int id PK
        text title
        text summary
        text emoji
        text age
        text color
        text poster
        text published_at
        int release_days
    }
    episodes {
        int story_id PK, FK
        int ep_no PK
        text title
        text video_file
        int duration
    }
    favorites {
        int user_id PK, FK
        int story_id PK, FK
    }
    progress {
        int user_id PK, FK
        int story_id PK, FK
        int episode
        real position
        text updated_at
    }
    demo_orders {
        text token PK
        int user_id FK
        int plan
        int amount
        text status
        text created_at
        text confirmed_at
    }
```

## 1) เอนทิตี (Entity)
| เอนทิตี | ความหมาย |
|---|---|
| users | สมาชิก |
| user_profiles | ข้อมูลส่วนตัวของสมาชิก (ชื่อที่แสดง เบอร์โทร) |
| stories | เรื่องผี (บริการหลักของแอป) 1 เรื่องมีหลายตอน |
| episodes | ตอน (คลิปวิดีโอ) ของแต่ละเรื่อง |
| favorites | เรื่องโปรดของสมาชิก |
| progress | ตอนและวินาทีที่สมาชิกดูค้างไว้ |
| demo_orders | การลงทะเบียน/สั่งซื้อแพ็กเกจ |

## 2) แอดทริบิวต์ (Attribute)
ดูในกล่องของแต่ละเอนทิตีในแผนภาพด้านบน
(PK = คีย์หลัก, FK = คีย์นอก, UK = ค่าไม่ซ้ำ) ตัวอย่างที่ตรงกับสไลด์: ชื่อ (`display_name`), เบอร์โทร (`phone`), อีเมล (`email`)

## 3) ความสัมพันธ์ (Relationship)
| แบบ | ความสัมพันธ์ | อธิบาย |
|---|---|---|
| 1:1 | users — user_profiles | สมาชิก 1 คนมีโปรไฟล์ได้ 1 ชุด (`user_id` เป็นทั้ง PK และ FK) |
| 1:N | users — demo_orders | สมาชิก 1 คนมีได้หลายคำสั่งซื้อ |
| 1:N | stories — episodes | เรื่อง 1 เรื่องมีหลายตอน (แต่ละตอนคือไฟล์คลิป 1 ไฟล์) |
| N:M | users — stories (favorites) | สมาชิกกดโปรดได้หลายเรื่อง เรื่องหนึ่งมีหลายคนกดโปรด |
| N:M | users — stories (progress) | สมาชิกดูค้างได้หลายเรื่อง (จำตอน + วินาที) เรื่องหนึ่งมีหลายคนดู |

> N:M แยกเป็นตารางกลาง (favorites, progress) ที่ใช้คีย์ผสม (user_id, story_id)
