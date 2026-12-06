
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"at": string,"changes": Json | null,"created_at": string,"entity": string,"entity_id": string,"id": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"at"?: string,"changes"?: Json | null,"created_at"?: string,"entity": string,"entity_id": string,"id"?: never,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"at"?: string,"changes"?: Json | null,"created_at"?: string,"entity"?: string,"entity_id"?: string,"id"?: never,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"batch_materials": {
                  Row: {
                    "batch_id": number,"created_at": string,"id": number,"is_overridden": boolean,"material_id": number,"planned_qty": number,"qty_used": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": number,"created_at"?: string,"id"?: never,"is_overridden"?: boolean,"material_id": number,"planned_qty": number,"qty_used": number,"updated_at"?: string
                  }
                  Update: {
                    "batch_id"?: number,"created_at"?: string,"id"?: never,"is_overridden"?: boolean,"material_id"?: number,"planned_qty"?: number,"qty_used"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "batch_materials_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "production_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_materials_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_materials_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    }
                  ]
                },"customer_prices": {
                  Row: {
                    "active": boolean,"created_at": string,"customer_id": number,"id": number,"price": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"customer_id": number,"id"?: never,"price": number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"customer_id"?: number,"id"?: never,"price"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_prices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "active": boolean,"contact": string | null,"created_at": string,"credit_limit": number,"delivery_address": string | null,"gst_no": string | null,"id": number,"name": string,"opening_bal": number,"payment_terms": string | null,"route_id": number | null,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"contact"?: string | null,"created_at"?: string,"credit_limit"?: number,"delivery_address"?: string | null,"gst_no"?: string | null,"id"?: never,"name": string,"opening_bal"?: number,"payment_terms"?: string | null,"route_id"?: number | null,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"contact"?: string | null,"created_at"?: string,"credit_limit"?: number,"delivery_address"?: string | null,"gst_no"?: string | null,"id"?: never,"name"?: string,"opening_bal"?: number,"payment_terms"?: string | null,"route_id"?: number | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"deliveries": {
                  Row: {
                    "client_request_id": string | null,"created_at": string,"created_by": string | null,"delivered_on": string,"driver_id": string,"id": number,"route_id": number | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"delivered_on"?: string,"driver_id": string,"id"?: never,"route_id"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"delivered_on"?: string,"driver_id"?: string,"id"?: never,"route_id"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deliveries_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"delivery_items": {
                  Row: {
                    "confirmed_at": string | null,"confirmed_by": string | null,"created_at": string,"delivered": number,"delivery_id": number,"id": number,"order_item_id": number,"over_delivered": boolean,"reason": string | null,"returned": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"delivered"?: number,"delivery_id": number,"id"?: never,"order_item_id": number,"over_delivered"?: boolean,"reason"?: string | null,"returned"?: number,"updated_at"?: string
                  }
                  Update: {
                    "confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"delivered"?: number,"delivery_id"?: number,"id"?: never,"order_item_id"?: number,"over_delivered"?: boolean,"reason"?: string | null,"returned"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "delivery_items_delivery_id_fkey"
      columns: ["delivery_id"]
isOneToOne: false
      referencedRelation: "deliveries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "delivery_items_order_item_id_fkey"
      columns: ["order_item_id"]
isOneToOne: true
      referencedRelation: "order_items"
      referencedColumns: ["id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"job_title": string | null,"name": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"job_title"?: string | null,"name": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"job_title"?: string | null,"name"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"finished_goods_movements": {
                  Row: {
                    "batch_id": number | null,"client_request_id": string | null,"created_at": string,"id": number,"product_id": number,"qty": number,"reason": string | null,"source_id": number | null,"source_table": string,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"product_id": number,"qty": number,"reason"?: string | null,"source_id"?: number | null,"source_table": string,"type": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"product_id"?: number,"qty"?: number,"reason"?: string | null,"source_id"?: number | null,"source_table"?: string,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "created_at": string,"id": number,"order_id": number,"product_id": number,"qty": number,"unit_price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"order_id": number,"product_id": number,"qty": number,"unit_price": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"order_id"?: number,"product_id"?: number,"qty"?: number,"unit_price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "v_order_value"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"order_template_items": {
                  Row: {
                    "created_at": string,"id": number,"product_id": number,"qty": number,"template_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"product_id": number,"qty": number,"template_id": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"product_id"?: number,"qty"?: number,"template_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_template_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_template_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_template_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_template_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_template_items_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "order_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"order_templates": {
                  Row: {
                    "active": boolean,"created_at": string,"created_by": string | null,"customer_id": number,"id": number,"name": string,"notes": string | null,"route_id": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"customer_id": number,"id"?: never,"name": string,"notes"?: string | null,"route_id"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"customer_id"?: number,"id"?: never,"name"?: string,"notes"?: string | null,"route_id"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_templates_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_templates_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "cancel_reason": string | null,"client_request_id": string | null,"created_at": string,"created_by": string | null,"customer_id": number,"delivery_date": string,"id": number,"notes": string | null,"order_date": string,"route_id": number | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id": number,"delivery_date": string,"id"?: never,"notes"?: string | null,"order_date"?: string,"route_id"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: number,"delivery_date"?: string,"id"?: never,"notes"?: string | null,"order_date"?: string,"route_id"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"product_prices": {
                  Row: {
                    "changed_by": string | null,"created_at": string,"effective_from": string,"id": number,"price": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by"?: string | null,"created_at"?: string,"effective_from"?: string,"id"?: never,"price": number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "changed_by"?: string | null,"created_at"?: string,"effective_from"?: string,"id"?: never,"price"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"production_batches": {
                  Row: {
                    "batch_no": string,"client_request_id": string | null,"created_at": string,"created_by": string | null,"expiry_date": string,"id": number,"product_id": number,"production_date": string,"qty_produced": number,"recycled_used": number,"updated_at": string,"wastage_qty": number,"wastage_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_no": string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"expiry_date": string,"id"?: never,"product_id": number,"production_date": string,"qty_produced": number,"recycled_used"?: number,"updated_at"?: string,"wastage_qty"?: number,"wastage_reason"?: string | null
                  }
                  Update: {
                    "batch_no"?: string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"expiry_date"?: string,"id"?: never,"product_id"?: number,"production_date"?: string,"qty_produced"?: number,"recycled_used"?: number,"updated_at"?: string,"wastage_qty"?: number,"wastage_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"production_plan_items": {
                  Row: {
                    "created_at": string,"id": number,"ordered_qty": number,"plan_id": number,"planned_qty": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"ordered_qty"?: number,"plan_id": number,"planned_qty"?: number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"ordered_qty"?: number,"plan_id"?: number,"planned_qty"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_plan_items_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "production_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_plan_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_plan_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "production_plan_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "production_plan_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"production_plans": {
                  Row: {
                    "created_at": string,"created_by": string | null,"day_closed_at": string | null,"id": number,"notes": string | null,"plan_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"day_closed_at"?: string | null,"id"?: never,"notes"?: string | null,"plan_date": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"day_closed_at"?: string | null,"id"?: never,"notes"?: string | null,"plan_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"products": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"price": number,"recyclable": boolean,"shelf_life_days": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"price": number,"recyclable"?: boolean,"shelf_life_days": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"price"?: number,"recyclable"?: boolean,"shelf_life_days"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"created_at": string,"employee_id": number | null,"id": number,"role": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"employee_id"?: number | null,"id"?: never,"role": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"employee_id"?: number | null,"id"?: never,"role"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: true
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"purchase_items": {
                  Row: {
                    "created_at": string,"id": number,"line_total": number | null,"material_id": number,"purchase_id": number,"qty": number,"rate": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"line_total"?: never,"material_id": number,"purchase_id": number,"qty": number,"rate": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"line_total"?: never,"material_id"?: number,"purchase_id"?: number,"qty"?: number,"rate"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    },{
      foreignKeyName: "purchase_items_purchase_id_fkey"
      columns: ["purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["id"]
    }
                  ]
                },"purchases": {
                  Row: {
                    "bill_no": string,"client_request_id": string | null,"created_at": string,"created_by": string | null,"id": number,"notes": string | null,"purchase_date": string,"supplier_id": number,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bill_no": string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"notes"?: string | null,"purchase_date": string,"supplier_id": number,"total"?: number,"updated_at"?: string
                  }
                  Update: {
                    "bill_no"?: string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"notes"?: string | null,"purchase_date"?: string,"supplier_id"?: number,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchases_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"raw_material_movements": {
                  Row: {
                    "batch_id": number | null,"client_request_id": string | null,"created_at": string,"id": number,"material_id": number,"qty": number,"reason": string | null,"source_id": number | null,"source_table": string,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"material_id": number,"qty": number,"reason"?: string | null,"source_id"?: number | null,"source_table": string,"type": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"material_id"?: number,"qty"?: number,"reason"?: string | null,"source_id"?: number | null,"source_table"?: string,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "raw_material_movements_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "raw_material_movements_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    }
                  ]
                },"raw_materials": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"reorder_level": number,"unit": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"reorder_level"?: number,"unit": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"reorder_level"?: number,"unit"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recipe_items": {
                  Row: {
                    "created_at": string,"id": number,"material_id": number,"qty_per_100_pieces": number,"recipe_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"material_id": number,"qty_per_100_pieces": number,"recipe_id": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"material_id"?: number,"qty_per_100_pieces"?: number,"recipe_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    },{
      foreignKeyName: "recipe_items_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"recipes": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"notes": string | null,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"notes"?: string | null,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"notes"?: string | null,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"recycle_entries": {
                  Row: {
                    "client_request_id": string | null,"created_at": string,"entry_date": string,"id": number,"loss_pct": number,"loss_qty": number,"loss_value": number,"product_id": number,"qty_returned": number,"source": string,"source_id": number | null,"updated_at": string,"usable_qty": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"created_at"?: string,"entry_date"?: string,"id"?: never,"loss_pct": number,"loss_qty": number,"loss_value"?: number,"product_id": number,"qty_returned": number,"source": string,"source_id"?: number | null,"updated_at"?: string,"usable_qty": number,"user_id"?: string
                  }
                  Update: {
                    "client_request_id"?: string | null,"created_at"?: string,"entry_date"?: string,"id"?: never,"loss_pct"?: number,"loss_qty"?: number,"loss_value"?: number,"product_id"?: number,"qty_returned"?: number,"source"?: string,"source_id"?: number | null,"updated_at"?: string,"usable_qty"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recycle_entries_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recycle_entries_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recycle_entries_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recycle_entries_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"recycled_stock_movements": {
                  Row: {
                    "created_at": string,"id": number,"product_id": number,"qty": number,"source_id": number | null,"source_table": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"product_id": number,"qty": number,"source_id"?: number | null,"source_table": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"product_id"?: number,"qty"?: number,"source_id"?: number | null,"source_table"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recycled_stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recycled_stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recycled_stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "recycled_stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"routes": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"suppliers": {
                  Row: {
                    "active": boolean,"address": string | null,"created_at": string,"gst_no": string | null,"id": number,"name": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"gst_no"?: string | null,"id"?: never,"name": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"gst_no"?: string | null,"id"?: never,"name"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_daily_order_summary": {
                  Row: {
                    "delivery_date": string,"product_id": number,"product_name": string,"route_id": number | null,"route_name": string | null,"total_qty": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "orders_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"v_finished_goods_stock": {
                  Row: {
                    "active": boolean,"name": string,"product_id": number,"recyclable": boolean,"shelf_life_days": number,"stock_qty": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_order_value": {
                  Row: {
                    "customer_id": number,"effective_value": number | null,"order_id": number,"ordered_value": number | null,"status": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"v_product_cost": {
                  Row: {
                    "cost_per_100_pieces": number | null,"cost_per_piece": number | null,"product_id": number,"product_name": string,"selling_price": number
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_raw_material_stock": {
                  Row: {
                    "active": boolean,"material_id": number,"name": string,"reorder_level": number,"stock_qty": number | null,"unit": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_recycled_stock": {
                  Row: {
                    "active": boolean,"name": string,"product_id": number,"recyclable": boolean,"stock_qty": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_wastage_report": {
                  Row: {
                    "product_id": number | null,"product_name": string,"recycle_loss_qty": number | null,"recycle_loss_value": number | null,"report_date": string | null,"total_loss_qty": number | null,"total_loss_value": number | null,"wastage_qty": number | null,"wastage_value": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "adjust_stock":
{ Args: { "p_client_request_id"?: string,"p_item_id": number,"p_kind": string,"p_qty": number,"p_reason": string }; Returns: number
                           },
"cancel_order":
{ Args: { "p_order_id": number,"p_reason": string }; Returns: undefined
                           },
"change_price":
{ Args: { "p_price": number,"p_product_id": number }; Returns: number
                           },
"confirm_delivery":
{ Args: { "p_client_request_id"?: string,"p_delivery_id": number,"p_lines": Json }; Returns: undefined
                           },
"create_delivery":
{ Args: { "p_client_request_id"?: string,"p_delivered_on": string,"p_driver_id": string,"p_order_item_ids": (number)[],"p_route_id": number }; Returns: number
                           },
"create_order":
{ Args: { "p_client_request_id"?: string,"p_customer_id": number,"p_delivery_date": string,"p_items": Json,"p_notes"?: string,"p_route_id": number }; Returns: number
                           },
"create_production_plan":
{ Args: { "p_plan_date": string }; Returns: number
                           },
"create_purchase":
{ Args: { "p_bill_no": string,"p_client_request_id"?: string,"p_items": Json,"p_notes"?: string,"p_purchase_date": string,"p_supplier_id": number }; Returns: number
                           },
"edit_order":
{ Args: { "p_delivery_date": string,"p_items": Json,"p_notes"?: string,"p_order_id": number,"p_route_id": number }; Returns: Json
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"employee_id": number,"employee_name": string,"role": string,"user_id": string
            }[]
                           },
"health_ping":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"latest_rate":
{ Args: { "p_material_id": number }; Returns: number
                           },
"record_batch":
{ Args: { "p_allow_negative"?: boolean,"p_client_request_id"?: string,"p_negative_reason"?: string,"p_overrides"?: Json,"p_product_id": number,"p_production_date": string,"p_qty_produced": number,"p_recycled_used"?: number,"p_wastage_qty"?: number,"p_wastage_reason"?: string }; Returns: Json
                           },
"recycle_stock":
{ Args: { "p_client_request_id"?: string,"p_entry_date"?: string,"p_loss_pct"?: number,"p_product_id": number,"p_qty": number,"p_source"?: string,"p_source_id"?: number }; Returns: number
                           },
"repeat_order":
{ Args: { "p_client_request_id"?: string,"p_new_delivery_date": string,"p_source_id": number,"p_source_type": string }; Returns: number
                           },
"save_order_template":
{ Args: { "p_customer_id": number,"p_items": Json,"p_name": string,"p_notes"?: string,"p_route_id": number }; Returns: number
                           },
"set_customer_price":
{ Args: { "p_active"?: boolean,"p_customer_id": number,"p_price": number,"p_product_id": number }; Returns: number
                           },
"set_opening_stock":
{ Args: { "p_client_request_id"?: string,"p_material_id": number,"p_qty": number }; Returns: number
                           },
"update_production_plan_item":
{ Args: { "p_plan_id": number,"p_planned_qty": number,"p_product_id": number }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
