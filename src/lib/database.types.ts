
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
                },"cash_closings": {
                  Row: {
                    "actual_cash": number,"closed_by": string,"closing_date": string,"created_at": string,"diff": number,"expected_cash": number,"float_change_reason": string | null,"id": number,"opening_float": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cash": number,"closed_by"?: string,"closing_date": string,"created_at"?: string,"diff": number,"expected_cash": number,"float_change_reason"?: string | null,"id"?: never,"opening_float": number,"updated_at"?: string
                  }
                  Update: {
                    "actual_cash"?: number,"closed_by"?: string,"closing_date"?: string,"created_at"?: string,"diff"?: number,"expected_cash"?: number,"float_change_reason"?: string | null,"id"?: never,"opening_float"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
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
                },"expense_categories": {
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
                },"expenses": {
                  Row: {
                    "amount": number,"category_id": number,"client_request_id": string | null,"created_at": string,"id": number,"note": string | null,"payment_mode": string,"spent_on": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id": number,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"note"?: string | null,"payment_mode"?: string,"spent_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"category_id"?: number,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"note"?: string | null,"payment_mode"?: string,"spent_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    }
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
                },"import_batches": {
                  Row: {
                    "client_request_id": string | null,"created_at": string,"created_by": string | null,"id": number,"inserted_count": number,"mode": string,"sheet_name": string,"skipped_count": number,"updated_at": string,"updated_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"inserted_count"?: number,"mode": string,"sheet_name": string,"skipped_count"?: number,"updated_at"?: string,"updated_count"?: number
                  }
                  Update: {
                    "client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"inserted_count"?: number,"mode"?: string,"sheet_name"?: string,"skipped_count"?: number,"updated_at"?: string,"updated_count"?: number
                  }
                  Relationships: [
                    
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
      referencedRelation: "v_order_payment_status"
      referencedColumns: ["order_id"]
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
                },"payment_allocations": {
                  Row: {
                    "amount": number,"created_at": string,"id": number,"order_id": number | null,"payment_id": number,"pos_sale_id": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: never,"order_id"?: number | null,"payment_id": number,"pos_sale_id"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: never,"order_id"?: number | null,"payment_id"?: number,"pos_sale_id"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_allocations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "v_order_payment_status"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payment_allocations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "v_order_value"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payment_allocations_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_pos_sale_id_fkey"
      columns: ["pos_sale_id"]
isOneToOne: false
      referencedRelation: "pos_sales"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"client_request_id": string | null,"created_at": string,"customer_id": number,"handed_over": boolean,"handed_over_at": string | null,"handed_over_by": string | null,"id": number,"mode": string,"paid_on": string,"received_by": string,"reference": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"client_request_id"?: string | null,"created_at"?: string,"customer_id": number,"handed_over"?: boolean,"handed_over_at"?: string | null,"handed_over_by"?: string | null,"id"?: never,"mode": string,"paid_on"?: string,"received_by"?: string,"reference"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"client_request_id"?: string | null,"created_at"?: string,"customer_id"?: number,"handed_over"?: boolean,"handed_over_at"?: string | null,"handed_over_by"?: string | null,"id"?: never,"mode"?: string,"paid_on"?: string,"received_by"?: string,"reference"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"pos_payments": {
                  Row: {
                    "amount": number,"created_at": string,"id": number,"mode": string,"sale_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: never,"mode": string,"sale_id": number,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: never,"mode"?: string,"sale_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pos_payments_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "pos_sales"
      referencedColumns: ["id"]
    }
                  ]
                },"pos_sale_items": {
                  Row: {
                    "created_at": string,"id": number,"line_total": number,"product_id": number,"qty": number,"sale_id": number,"unit_price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"line_total": number,"product_id": number,"qty": number,"sale_id": number,"unit_price": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"line_total"?: number,"product_id"?: number,"qty"?: number,"sale_id"?: number,"unit_price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pos_sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pos_sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "pos_sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_product_cost"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "pos_sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_recycled_stock"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "pos_sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "pos_sales"
      referencedColumns: ["id"]
    }
                  ]
                },"pos_sales": {
                  Row: {
                    "bill_no": string,"client_request_id": string | null,"created_at": string,"created_by": string | null,"credit_amount": number,"customer_id": number | null,"id": number,"paid_amount": number,"pay_status": string,"sale_date": string,"total": number,"updated_at": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"voided_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bill_no": string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"credit_amount"?: number,"customer_id"?: number | null,"id"?: never,"paid_amount"?: number,"pay_status": string,"sale_date"?: string,"total": number,"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"voided_on"?: string | null
                  }
                  Update: {
                    "bill_no"?: string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"credit_amount"?: number,"customer_id"?: number | null,"id"?: never,"paid_amount"?: number,"pay_status"?: string,"sale_date"?: string,"total"?: number,"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"voided_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pos_sales_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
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
            "v_credit_report": {
                  Row: {
                    "balance": number | null,"credit_limit": number | null,"customer_id": number | null,"customer_name": string | null,"customer_type": string | null,"over_limit_by": number | null,"route_id": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_customer_ageing": {
                  Row: {
                    "bucket_0_7": number | null,"bucket_16_30": number | null,"bucket_30_plus": number | null,"bucket_8_15": number | null,"customer_id": number | null,"customer_name": string | null,"total_outstanding": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_customer_balance": {
                  Row: {
                    "balance": number | null,"credit_limit": number | null,"customer_id": number | null,"customer_name": string | null,"customer_type": string | null,"delivered_order_value": number | null,"opening_bal": number | null,"payments_total": number | null,"pos_credit_sales": number | null,"route_id": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_customer_balance_basic": {
                  Row: {
                    "balance": number | null,"credit_limit": number | null,"customer_id": number | null,"customer_name": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_customer_ledger": {
                  Row: {
                    "created_at": string | null,"credit": number | null,"customer_id": number | null,"debit": number | null,"entry_date": string | null,"entry_id": number | null,"entry_type": string | null,"reference": string | null,"running_balance": number | null,"sort_order": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_daily_order_summary": {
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
                },"v_day_cash_summary": {
                  Row: {
                    "actual_cash": number | null,"cash_expenses": number | null,"cash_pos_sales": number | null,"cash_voids_on_date": number | null,"closed_by": string | null,"diff": number | null,"expected_cash": number | null,"float_change_reason": string | null,"handed_over_cash_collections": number | null,"is_closed": boolean | null,"opening_float": number | null,"summary_date": string | null,"upi_pos_sales": number | null,"upi_voids_on_date": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_finished_goods_stock": {
                  Row: {
                    "active": boolean,"name": string,"product_id": number,"recyclable": boolean,"shelf_life_days": number,"stock_qty": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_order_payment_status": {
                  Row: {
                    "allocated_amount": number | null,"customer_id": number,"effective_value": number | null,"order_id": number,"outstanding": number | null,"payment_status": string | null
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
                },"v_sales_summary_by_channel": {
                  Row: {
                    "bill_count": number | null,"channel": string | null,"customer_id": number | null,"customer_name": string | null,"gross_amount": number | null,"product_id": number | null,"product_name": string | null,"qty_sold": number | null,"route_id": number | null,"route_name": string | null,"sale_date": string | null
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
"allocate_payment":
{ Args: { "p_allocations": Json,"p_payment_id": number }; Returns: undefined
                           },
"cancel_order":
{ Args: { "p_order_id": number,"p_reason": string }; Returns: undefined
                           },
"change_price":
{ Args: { "p_price": number,"p_product_id": number }; Returns: number
                           },
"check_credit":
{ Args: { "p_customer_id": number,"p_extra_amount"?: number }; Returns: Json
                           },
"close_cash":
{ Args: { "p_actual_cash": number,"p_closing_date": string,"p_float_change_reason"?: string,"p_opening_float": number }; Returns: number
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
"create_pos_sale":
{ Args: { "p_client_request_id"?: string,"p_customer_id"?: number,"p_items"?: Json,"p_payments"?: Json,"p_sale_date"?: string }; Returns: Json
                           },
"create_production_plan":
{ Args: { "p_plan_date": string }; Returns: number
                           },
"create_purchase":
{ Args: { "p_bill_no": string,"p_client_request_id"?: string,"p_items": Json,"p_notes"?: string,"p_purchase_date": string,"p_supplier_id": number }; Returns: number
                           },
"customer_ageing_as_of":
{ Args: { "p_as_of"?: string }; Returns: {
              "bucket_0_7": number,"bucket_16_30": number,"bucket_30_plus": number,"bucket_8_15": number,"customer_id": number,"customer_name": string,"total_outstanding": number
            }[]
                           },
"dashboard_summary":
{ Args: { "p_from_date"?: string,"p_to_date"?: string }; Returns: Json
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
"import_customers":
{ Args: { "p_client_request_id"?: string,"p_mode"?: string,"p_rows": Json }; Returns: Json
                           },
"import_employees":
{ Args: { "p_client_request_id"?: string,"p_mode"?: string,"p_rows": Json }; Returns: Json
                           },
"import_products":
{ Args: { "p_client_request_id"?: string,"p_mode"?: string,"p_rows": Json }; Returns: Json
                           },
"import_raw_materials":
{ Args: { "p_client_request_id"?: string,"p_mode"?: string,"p_rows": Json }; Returns: Json
                           },
"import_suppliers":
{ Args: { "p_client_request_id"?: string,"p_mode"?: string,"p_rows": Json }; Returns: Json
                           },
"latest_rate":
{ Args: { "p_material_id": number }; Returns: number
                           },
"receive_cash_handover":
{ Args: { "p_payment_ids": (number)[] }; Returns: number
                           },
"record_batch":
{ Args: { "p_allow_negative"?: boolean,"p_client_request_id"?: string,"p_negative_reason"?: string,"p_overrides"?: Json,"p_product_id": number,"p_production_date": string,"p_qty_produced": number,"p_recycled_used"?: number,"p_wastage_qty"?: number,"p_wastage_reason"?: string }; Returns: Json
                           },
"record_expense":
{ Args: { "p_amount": number,"p_category_id": number,"p_client_request_id"?: string,"p_note"?: string,"p_payment_mode"?: string,"p_spent_on"?: string }; Returns: number
                           },
"record_payment":
{ Args: { "p_allocations"?: Json,"p_amount": number,"p_client_request_id"?: string,"p_customer_id": number,"p_mode": string,"p_paid_on"?: string,"p_reference"?: string }; Returns: number
                           },
"recycle_stock":
{ Args: { "p_client_request_id"?: string,"p_entry_date"?: string,"p_loss_pct"?: number,"p_product_id": number,"p_qty": number,"p_source"?: string,"p_source_id"?: number }; Returns: number
                           },
"repeat_order":
{ Args: { "p_client_request_id"?: string,"p_new_delivery_date": string,"p_source_id": number,"p_source_type": string }; Returns: number
                           },
"report_customer_credit":
{ Args: { "p_as_of"?: string }; Returns: {
              "bucket_0_7": number,"bucket_16_30": number,"bucket_30_plus": number,"bucket_8_15": number,"credit_limit": number,"customer_id": number,"customer_name": string,"customer_type": string,"outstanding": number,"over_limit": boolean,"paid": number
            }[]
                           },
"report_sales_summary":
{ Args: { "p_from_date": string,"p_group_by": string,"p_to_date": string }; Returns: {
              "group_key": string,"group_label": string,"order_qty": number,"order_sales": number,"pos_qty": number,"pos_sales": number,"total_qty": number,"total_sales": number
            }[]
                           },
"save_order_template":
{ Args: { "p_customer_id": number,"p_items": Json,"p_name": string,"p_notes"?: string,"p_route_id": number }; Returns: number
                           },
"set_customer_price":
{ Args: { "p_active"?: boolean,"p_customer_id": number,"p_price": number,"p_product_id": number }; Returns: number
                           },
"set_opening_balance":
{ Args: { "p_amount": number,"p_customer_id": number,"p_reason": string }; Returns: undefined
                           },
"set_opening_stock":
{ Args: { "p_client_request_id"?: string,"p_material_id": number,"p_qty": number }; Returns: number
                           },
"update_production_plan_item":
{ Args: { "p_plan_id": number,"p_planned_qty": number,"p_product_id": number }; Returns: undefined
                           },
"v_day_cash_summary_for_date":
{ Args: { "p_date"?: string }; Returns: {
              "actual_cash": number,"cash_expenses": number,"cash_pos_sales": number,"cash_voids_on_date": number,"closed_by": string,"diff": number,"expected_cash": number,"float_change_reason": string,"handed_over_cash_collections": number,"is_closed": boolean,"opening_float": number,"summary_date": string,"upi_pos_sales": number,"upi_voids_on_date": number
            }[]
                           },
"void_pos_sale":
{ Args: { "p_reason": string,"p_sale_id": number }; Returns: undefined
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
